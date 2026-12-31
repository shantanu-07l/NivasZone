const crypto = require("crypto");
const mongoose = require("mongoose");
const Payment = require("../models/payment");
const Booking = require("../models/booking");
const NotificationService = require("../services/notification.service");
const { withTransaction, TransactionAbortError } = require("../utils/withTransaction");
const {
  getHoldCutoff,
  acquireListingBookingLock,
  expireStalePendingBookings,
  findOverlappingBooking,
} = require("./booking");

const UPI_REGEX = /^[\w.-]+@[\w.-]+$/;
const CARD_DIGITS_REGEX = /^[0-9]{16}$/;
const AMOUNT_TOLERANCE = 0.01;
const MAX_IDEMPOTENCY_KEY_LEN = 128;

const normalizeIdempotencyKey = (rawKey) => {
  if (typeof rawKey !== "string") return undefined;
  const trimmed = rawKey.trim();
  if (!trimmed || trimmed.length > MAX_IDEMPOTENCY_KEY_LEN) return undefined;
  return trimmed;
};

const issueGatewayIdempotencyKey = (req, bookingId) => {
  const key = crypto.randomBytes(24).toString("hex");
  if (req.session) {
    if (!req.session.paymentIdempotencyKeys) {
      req.session.paymentIdempotencyKeys = {};
    }
    const existing = Array.isArray(req.session.paymentIdempotencyKeys[bookingId])
      ? req.session.paymentIdempotencyKeys[bookingId]
      : [];
    existing.push(key);
    // Keep only the 5 most recent tokens per booking in session
    req.session.paymentIdempotencyKeys[bookingId] = existing.slice(-5);
  }
  return key;
};

const isSessionIssuedKey = (req, bookingId, key) => {
  const keys = req.session?.paymentIdempotencyKeys?.[bookingId];
  if (!Array.isArray(keys) || keys.length === 0) return false;
  return keys.includes(key);
};

// Verify payment payload using NivasZone's existing mock gateway rules
const verifyMockPaymentPayload = ({ upiId, cardNumber, paymentStatus, status }) => {
  const explicitStatus = paymentStatus ?? status;
  if (explicitStatus !== undefined && explicitStatus !== "success") {
    return { valid: false, reason: "Payment was not verified as successful." };
  }

  const trimmedUpi = typeof upiId === "string" ? upiId.trim() : "";
  const cleanedCard = typeof cardNumber === "string" ? cardNumber.replace(/\s+/g, "") : "";

  if (trimmedUpi) {
    if (!UPI_REGEX.test(trimmedUpi)) {
      return { valid: false, reason: "Please enter a valid UPI ID." };
    }
    return { valid: true, method: "upi", upiId: trimmedUpi, cardNumber: undefined };
  }

  if (cleanedCard) {
    if (!CARD_DIGITS_REGEX.test(cleanedCard)) {
      return { valid: false, reason: "Please enter a valid 16-digit card number." };
    }
    return { valid: true, method: "card", upiId: undefined, cardNumber: cardNumber.trim() };
  }

  return { valid: false, reason: "Missing payment verification details. Please complete payment through the gateway." };
};

// ==============================
// SHOW MOCK PAYMENT GATEWAY
// ==============================
module.exports.showGateway = async (req, res) => {
  try {
    const { bookingId } = req.query;
    if (!mongoose.Types.ObjectId.isValid(bookingId)) {
      req.flash("error", "Booking not found.");
      return res.redirect("/dashboard");
    }

    const booking = await Booking.findById(bookingId).populate("listingId");
    if (!booking) {
      req.flash("error", "Booking not found.");
      return res.redirect("/dashboard");
    }
    if (booking.listingId && booking.listingId.owner.equals(req.user._id)) {
      req.flash("error", "You cannot book your own listing! ❌");
      return res.redirect(`/listings/${booking.listingId._id}`);
    }
    if (booking.userId && !booking.userId.equals(req.user._id)) {
      req.flash("error", "You are not authorized to pay for this booking.");
      return res.redirect("/dashboard");
    }
    if (booking.isPaid || booking.status === "confirmed") {
      req.flash("error", "This booking is already paid and confirmed!");
      return res.redirect(`/bookings/${booking._id}`);
    }

    const tenMinsAgo = getHoldCutoff();
    if (booking.status !== "pending" || (booking.createdAt && booking.createdAt < tenMinsAgo)) {
      req.flash("error", "Your 10-minute reservation hold has expired. Please select available dates again.");
      return res.redirect(booking.listingId ? `/listings/${booking.listingId._id}` : "/listings");
    }

    // Always display authoritative server-side amount (never trust query string amount)
    const authoritativeAmount = Number(booking.totalPrice).toFixed(2);
    const idempotencyKey = issueGatewayIdempotencyKey(req, booking._id.toString());

    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate, private");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.render("payments/mock-gateway", {
      bookingId: booking._id.toString(),
      amount: authoritativeAmount,
      idempotencyKey,
    });
  } catch (err) {
    console.error("Show Gateway Error:", err);
    req.flash("error", "Something went wrong.");
    res.redirect("/dashboard");
  }
};

// ==============================
// PAYMENT SUCCESS (Transactional + Verified + Idempotent)
// ==============================
module.exports.paymentSuccess = async (req, res) => {
  try {
    const { bookingId, upiId, cardNumber, amount, paymentStatus, status } = req.body;
    const idempotencyKey = normalizeIdempotencyKey(req.body.idempotencyKey);

    console.log("✅ paymentSuccess route triggered", req.body);

    if (!mongoose.Types.ObjectId.isValid(bookingId)) {
      req.flash("error", "Booking not found.");
      return res.redirect("/listings");
    }

    // Reject requests that provide no verifiable payment payload (e.g., redirect-only calls)
    const verification = verifyMockPaymentPayload({ upiId, cardNumber, paymentStatus, status });
    if (!verification.valid) {
      req.flash("error", verification.reason);
      return res.redirect(`/payments/mock-gateway?bookingId=${bookingId}`);
    }

    // If session issued gateway tokens for this booking, reject mismatched forged keys
    if (
      idempotencyKey &&
      req.session?.paymentIdempotencyKeys?.[bookingId] &&
      !isSessionIssuedKey(req, bookingId, idempotencyKey)
    ) {
      // Allow replay only if this exact key already recorded a payment for this booking
      const existingReplay = await Payment.findOne({ idempotencyKey, bookingId, status: "success" }).select("_id");
      if (!existingReplay) {
        req.flash("error", "Invalid or expired payment session. Please retry from the payment gateway.");
        return res.redirect(`/payments/mock-gateway?bookingId=${bookingId}`);
      }
    }

    const txResult = await withTransaction(async (session) => {
      const initialBooking = await Booking.findById(bookingId)
        .select("listingId")
        .session(session);

      if (!initialBooking) {
        throw new TransactionAbortError("BOOKING_NOT_FOUND", "Booking not found.");
      }

      // 1. Serialize concurrent payment & booking operations on the listing document
      const listing = await acquireListingBookingLock(initialBooking.listingId, session);
      if (!listing) {
        throw new TransactionAbortError("BOOKING_NOT_FOUND", "Listing not found.");
      }

      // 2. Re-read booking state after acquiring listing lock
      const existingBooking = await Booking.findById(bookingId).session(session);
      if (!existingBooking) {
        throw new TransactionAbortError("BOOKING_NOT_FOUND", "Booking not found.");
      }

      if (listing.owner.equals(req.user._id)) {
        throw new TransactionAbortError(
          "OWN_LISTING",
          "You cannot book your own listing! ❌",
          { listingId: listing._id }
        );
      }

      if (existingBooking.userId && !existingBooking.userId.equals(req.user._id)) {
        throw new TransactionAbortError(
          "UNAUTHORIZED",
          "You are not authorized to pay for this booking."
        );
      }

      // 3. Idempotency check by key (prevents duplicate records and cross-booking key reuse)
      if (idempotencyKey) {
        const existingByKey = await Payment.findOne({ idempotencyKey })
          .select("_id bookingId status")
          .session(session);

        if (existingByKey) {
          if (!existingByKey.bookingId.equals(existingBooking._id)) {
            throw new TransactionAbortError(
              "INVALID_IDEMPOTENCY_KEY",
              "Invalid payment request. Please try again from the payment gateway.",
              { bookingId: existingBooking._id }
            );
          }
          if (existingByKey.status === "success") {
            return { alreadyConfirmed: true, bookingId: existingBooking._id };
          }
        }
      }

      // 4. Idempotent return if booking is already confirmed & paid
      if (existingBooking.isPaid || existingBooking.status === "confirmed") {
        return { alreadyConfirmed: true, bookingId: existingBooking._id };
      }

      // Guard against duplicate success payment record even if booking flags were out of sync
      const existingSuccessPayment = await Payment.findOne({
        bookingId: existingBooking._id,
        status: "success",
      })
        .select("_id")
        .session(session);

      if (existingSuccessPayment) {
        return { alreadyConfirmed: true, bookingId: existingBooking._id };
      }

      // 5. Verify submitted amount (when provided) matches authoritative server price
      if (amount !== undefined && amount !== "") {
        const numericAmount = Number(amount);
        if (
          Number.isNaN(numericAmount) ||
          Math.abs(numericAmount - Number(existingBooking.totalPrice)) > AMOUNT_TOLERANCE
        ) {
          throw new TransactionAbortError(
            "AMOUNT_MISMATCH",
            "Payment amount does not match booking total. Please retry payment.",
            { bookingId: existingBooking._id }
          );
        }
      }

      // 6. Expire stale holds inside transaction and block paying for cancelled/expired bookings
      const tenMinsAgo = getHoldCutoff();
      await expireStalePendingBookings(listing._id, tenMinsAgo, session);

      if (
        existingBooking.status !== "pending" ||
        (existingBooking.createdAt && existingBooking.createdAt < tenMinsAgo)
      ) {
        if (existingBooking.status === "pending" && !existingBooking.isPaid) {
          existingBooking.status = "cancelled";
          await existingBooking.save({ session });
        }
        throw new TransactionAbortError(
          "EXPIRED",
          "Your 10-minute reservation hold has expired. Please select available dates again.",
          { listingId: listing._id }
        );
      }

      // 7. Defense-in-depth half-open overlap check before confirming
      const overlappingBooking = await findOverlappingBooking({
        listingId: listing._id,
        checkIn: existingBooking.checkIn,
        checkOut: existingBooking.checkOut,
        excludeBookingId: existingBooking._id,
        session,
        tenMinsAgo,
      });

      if (overlappingBooking) {
        throw new TransactionAbortError(
          "OVERLAP",
          "Selected dates are no longer available. Please choose different dates!",
          { listingId: listing._id }
        );
      }

      // 8. Create Payment using authoritative server-side booking totalPrice
      const paymentDoc = {
        bookingId,
        method: verification.method,
        upiId: verification.upiId,
        cardNumber: verification.cardNumber,
        amount: existingBooking.totalPrice,
        status: "success",
      };
      if (idempotencyKey) {
        paymentDoc.idempotencyKey = idempotencyKey;
      }

      const [payment] = await Payment.create([paymentDoc], { session });

      // 9. Conditional atomic update: transitions pending + unpaid -> confirmed + paid exactly once
      const updatedBooking = await Booking.findOneAndUpdate(
        {
          _id: bookingId,
          status: "pending",
          isPaid: false,
          createdAt: { $gte: tenMinsAgo },
        },
        {
          $set: {
            status: "confirmed",
            isPaid: true,
            paymentId: payment._id,
          },
        },
        {
          session,
          returnDocument: "after",
        }
      );

      if (!updatedBooking) {
        throw new TransactionAbortError(
          "EXPIRED",
          "Your 10-minute reservation hold has expired. Please select available dates again.",
          { listingId: listing._id }
        );
      }

      return { alreadyConfirmed: false, payment, bookingId: updatedBooking._id };
    });

    if (txResult.alreadyConfirmed) {
      req.flash("success", "This booking is already paid and confirmed!");
      return res.redirect(`/bookings/${txResult.bookingId}`);
    }

    // 10. Fetch updated booking after commit
    const booking = await Booking.findById(txResult.bookingId)
      .populate({
        path: "listingId",
        select: "title owner",
        populate: {
          path: "owner",
          select: "_id username",
        },
      })
      .populate("userId", "username");

    if (!booking) {
      req.flash("error", "Booking not found.");
      return res.redirect("/listings");
    }

    console.log("========== BOOKING DEBUG ==========");
    console.log("Guest Name:", booking.guestName);
    console.log("User:", booking.userId);
    console.log("Listing:", booking.listingId);
    console.log("==================================");

    // 11. Create & emit notification ONLY after transaction commit (deduplicated by unique index)
    try {
      const senderId = booking.userId?._id || req.user._id;
      await NotificationService.createBookingNotification({
        booking,
        payment: txResult.payment,
        senderId,
      });
    } catch (err) {
      console.error("Notification Error:", err);
    }

    // 12. Success Page
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate, private");
    res.render("payments/payment-success", {
      booking,
      listing: booking.listingId,
    });
  } catch (err) {
    // Handle DB-level unique index conflict (idempotencyKey or partial unique { bookingId, status: "success" })
    if (err && err.code === 11000 && mongoose.Types.ObjectId.isValid(req.body.bookingId)) {
      const existingBooking = await Booking.findById(req.body.bookingId).select("_id status isPaid");
      if (existingBooking && (existingBooking.isPaid || existingBooking.status === "confirmed")) {
        req.flash("success", "This booking is already paid and confirmed!");
        return res.redirect(`/bookings/${existingBooking._id}`);
      }
      req.flash("error", "Duplicate payment request detected. Please check your booking status.");
      return res.redirect(`/bookings/${req.body.bookingId}`);
    }

    if (err.isTransactionAbort) {
      req.flash("error", err.message);
      if (err.code === "UNAUTHORIZED") {
        return res.redirect("/dashboard");
      }
      if (err.code === "AMOUNT_MISMATCH" || err.code === "INVALID_IDEMPOTENCY_KEY") {
        return res.redirect(`/payments/mock-gateway?bookingId=${err.meta.bookingId}`);
      }
      if (err.code === "OWN_LISTING" || err.code === "EXPIRED" || err.code === "OVERLAP") {
        return res.redirect(`/listings/${err.meta.listingId}`);
      }
      return res.redirect("/listings");
    }

    if (err.code === "TRANSACTION_RETRY_EXHAUSTED") {
      req.flash("error", "High booking activity right now. Please try confirming payment again.");
      return res.redirect(`/payments/mock-gateway?bookingId=${req.body.bookingId}`);
    }

    console.error("Payment Success Error:", err);
    req.flash("error", "Payment failed.");
    return res.redirect("/listings");
  }
};

// ==============================
// PAYMENT FAILURE (Transactional + Conditional + Idempotent)
// ==============================
module.exports.paymentFailure = async (req, res) => {
  try {
    const { bookingId, upiId, cardNumber } = req.body;
    const rawKey = normalizeIdempotencyKey(req.body.idempotencyKey);
    const failureIdempotencyKey = rawKey
      ? (rawKey.endsWith(":failure") ? rawKey : `${rawKey}:failure`)
      : undefined;

    if (!mongoose.Types.ObjectId.isValid(bookingId)) {
      req.flash("error", "Booking not found.");
      return res.redirect("/listings");
    }

    const txResult = await withTransaction(async (session) => {
      const initialBooking = await Booking.findById(bookingId)
        .select("listingId")
        .session(session);

      if (!initialBooking) {
        throw new TransactionAbortError("BOOKING_NOT_FOUND", "Booking not found.");
      }

      // Serialize against concurrent paymentSuccess on the same listing
      const listing = await acquireListingBookingLock(initialBooking.listingId, session);
      if (!listing) {
        throw new TransactionAbortError("BOOKING_NOT_FOUND", "Listing not found.");
      }

      const booking = await Booking.findById(bookingId).session(session);
      if (!booking) {
        throw new TransactionAbortError("BOOKING_NOT_FOUND", "Booking not found.");
      }

      // Protection: If booking is already confirmed and paid, ignore failure/cancellation request!
      if (booking.isPaid || booking.status === "confirmed") {
        throw new TransactionAbortError(
          "ALREADY_CONFIRMED",
          "This booking is already confirmed and paid. Cancellation rejected!",
          { bookingId: booking._id }
        );
      }

      if (listing.owner.equals(req.user._id)) {
        throw new TransactionAbortError(
          "OWN_LISTING",
          "You cannot book your own listing! ❌",
          { listingId: listing._id }
        );
      }

      if (booking.userId && !booking.userId.equals(req.user._id)) {
        throw new TransactionAbortError(
          "UNAUTHORIZED",
          "You are not authorized to update this booking."
        );
      }

      // Deduplicate repeated failure submissions sharing the same idempotency key
      if (failureIdempotencyKey) {
        const existingFailure = await Payment.findOne({
          idempotencyKey: failureIdempotencyKey,
          bookingId: booking._id,
        })
          .select("_id")
          .session(session);

        if (existingFailure) {
          return booking;
        }
      }

      const paymentDoc = {
        bookingId,
        method: upiId ? "upi" : "card",
        upiId,
        cardNumber,
        amount: booking.totalPrice,
        status: "failure",
      };
      if (failureIdempotencyKey) {
        paymentDoc.idempotencyKey = failureIdempotencyKey;
      }

      const [payment] = await Payment.create([paymentDoc], { session });

      // Retain pending status so 10-minute hold lock remains active until 10 minutes expire;
      // conditional filter ensures a confirmed booking can never be reverted.
      await Booking.findOneAndUpdate(
        {
          _id: bookingId,
          status: "pending",
          isPaid: false,
        },
        {
          $set: {
            isPaid: false,
            paymentId: payment._id,
          },
        },
        {
          session,
          returnDocument: "after",
        }
      );

      return booking;
    });

    const booking = await Booking.findById(txResult._id).populate({
      path: "listingId",
      select: "title owner",
    });

    res.render("payments/payment-failure", {
      booking,
      bookingId,
    });
  } catch (err) {
    if (err && err.code === 11000 && mongoose.Types.ObjectId.isValid(req.body.bookingId)) {
      const booking = await Booking.findById(req.body.bookingId).populate({
        path: "listingId",
        select: "title owner",
      });
      if (booking && !booking.isPaid && booking.status !== "confirmed") {
        return res.render("payments/payment-failure", { booking, bookingId: req.body.bookingId });
      }
      if (booking) {
        req.flash("error", "This booking is already confirmed and paid. Cancellation rejected!");
        return res.redirect(`/bookings/${booking._id}`);
      }
    }

    if (err.isTransactionAbort) {
      req.flash("error", err.message);
      if (err.code === "UNAUTHORIZED") {
        return res.redirect("/dashboard");
      }
      if (err.code === "ALREADY_CONFIRMED") {
        return res.redirect(`/bookings/${err.meta.bookingId}`);
      }
      if (err.code === "OWN_LISTING") {
        return res.redirect(`/listings/${err.meta.listingId}`);
      }
      return res.redirect("/listings");
    }

    if (err.code === "TRANSACTION_RETRY_EXHAUSTED") {
      req.flash("error", "High booking activity right now. Please try again.");
      return res.redirect(`/payments/mock-gateway?bookingId=${req.body.bookingId}`);
    }

    console.error("Payment Failure Error:", err);
    req.flash("error", "Payment failed.");
    return res.redirect("/listings");
  }
};
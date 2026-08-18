const Payment = require("../models/payment");
const Booking = require("../models/booking");
const NotificationService = require("../services/notification.service");

// ==============================
// SHOW MOCK PAYMENT GATEWAY
// ==============================
module.exports.showGateway = async (req, res) => {
  try {
    const { bookingId, amount } = req.query;
    const booking = await Booking.findById(bookingId).populate("listingId");
    if (!booking) {
      req.flash("error", "Booking not found.");
      return res.redirect("/dashboard");
    }
    if (booking.listingId && booking.listingId.owner.equals(req.user._id)) {
      req.flash("error", "You cannot book your own listing! ❌");
      return res.redirect(`/listings/${booking.listingId._id}`);
    }
    if (booking.isPaid || booking.status === "confirmed") {
      req.flash("error", "This booking is already paid and confirmed!");
      return res.redirect(`/bookings/${booking._id}`);
    }
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate, private");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.render("payments/mock-gateway", { bookingId, amount });
  } catch (err) {
    console.error("Show Gateway Error:", err);
    req.flash("error", "Something went wrong.");
    res.redirect("/dashboard");
  }
};

// ==============================
// PAYMENT SUCCESS
// ==============================
module.exports.paymentSuccess = async (req, res) => {
  try {
    const { bookingId, upiId, cardNumber, amount } = req.body;

    console.log("✅ paymentSuccess route triggered", req.body);

    const existingBooking = await Booking.findById(bookingId).populate("listingId");
    if (!existingBooking) {
      req.flash("error", "Booking not found.");
      return res.redirect("/listings");
    }

    if (existingBooking.listingId && existingBooking.listingId.owner.equals(req.user._id)) {
      req.flash("error", "You cannot book your own listing! ❌");
      return res.redirect(`/listings/${existingBooking.listingId._id}`);
    }

    if (existingBooking.isPaid || existingBooking.status === "confirmed") {
      req.flash("success", "This booking is already paid and confirmed!");
      return res.redirect(`/bookings/${existingBooking._id}`);
    }

    // 1. Create Payment
    const payment = await Payment.create({
      bookingId,
      method: upiId ? "upi" : "card",
      upiId,
      cardNumber,
      amount,
      status: "success",
    });

    // 2. Update Booking
    await Booking.findByIdAndUpdate(
      bookingId,
      {
        status: "confirmed",
        isPaid: true,
        paymentId: payment._id,
      },
      {
        returnDocument: "after",
      }
    );

    // 3. Fetch Updated Booking
    const booking = await Booking.findById(bookingId)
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

    // 4. Create Notification
    try {
      await NotificationService.createBookingNotification({
        booking,
        payment,
        senderId: booking.userId._id,
      });
    } catch (err) {
      console.error("Notification Error:", err);
    }

    // 5. Success Page
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate, private");
    res.render("payments/payment-success", {
      booking,
      listing: booking.listingId,
    });

  } catch (err) {
    console.error("Payment Success Error:", err);
    req.flash("error", "Payment failed.");
    return res.redirect("/listings");
  }
};

// ==============================
// PAYMENT FAILURE
// ==============================
module.exports.paymentFailure = async (req, res) => {
  try {
    const { bookingId, upiId, cardNumber, amount } = req.body;

    const booking = await Booking.findById(bookingId)
      .populate({
        path: "listingId",
        select: "title owner",
      });

    if (!booking) {
      req.flash("error", "Booking not found.");
      return res.redirect("/listings");
    }

    // Protection: If booking is already confirmed and paid, ignore cancellation request!
    if (booking.isPaid || booking.status === "confirmed") {
      req.flash("error", "This booking is already confirmed and paid. Cancellation rejected!");
      return res.redirect(`/bookings/${booking._id}`);
    }

    if (booking.listingId && booking.listingId.owner.equals(req.user._id)) {
      req.flash("error", "You cannot book your own listing! ❌");
      return res.redirect(`/listings/${booking.listingId._id}`);
    }

    const payment = await Payment.create({
      bookingId,
      method: upiId ? "upi" : "card",
      upiId,
      cardNumber,
      amount,
      status: "failure",
    });

    // Retain pending status so 10-minute Green hold lock remains active until 10 minutes expire
    await Booking.findByIdAndUpdate(
      bookingId,
      {
        isPaid: false,
        paymentId: payment._id,
      },
      {
        returnDocument: "after",
      }
    );

    res.render("payments/payment-failure", {
      booking,
      bookingId,
    });

  } catch (err) {
    console.error("Payment Failure Error:", err);
    req.flash("error", "Payment failed.");
    return res.redirect("/listings");
  }
};
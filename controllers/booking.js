const mongoose = require("mongoose");
const Listing = require("../models/listing");
const Booking = require("../models/booking");
const Payment = require("../models/payment");
const { withTransaction, TransactionAbortError } = require("../utils/withTransaction");

const HOLD_DURATION_MS = 10 * 60 * 1000;

const getHoldCutoff = () => new Date(Date.now() - HOLD_DURATION_MS);

// Shared write-serialization lock: must be called inside a MongoDB transaction
// BEFORE checking availability or creating/updating a booking for a listing.
const acquireListingBookingLock = async (listingId, session) => {
  return await Listing.findByIdAndUpdate(
    listingId,
    { $inc: { bookingVersion: 1 } },
    { session, returnDocument: "after" }
  );
};

// Auto-cancel unpaid pending reservations older than 10 minutes
const expireStalePendingBookings = async (listingId, tenMinsAgo = getHoldCutoff(), session = null) => {
  const options = session ? { session } : {};
  return await Booking.updateMany(
    {
      listingId,
      status: "pending",
      isPaid: false,
      createdAt: { $lt: tenMinsAgo }
    },
    { $set: { status: "cancelled" } },
    options
  );
};

// Half-open date-interval overlap check:
// existing.checkIn < requested.checkOut AND existing.checkOut > requested.checkIn
// Blocks confirmed bookings and active (non-expired) pending reservations.
// Excludes cancelled and expired pending reservations.
const findOverlappingBooking = async ({
  listingId,
  checkIn,
  checkOut,
  excludeBookingId = null,
  session = null,
  tenMinsAgo = getHoldCutoff()
}) => {
  const query = {
    listingId,
    checkIn: { $lt: checkOut },
    checkOut: { $gt: checkIn },
    $or: [
      { status: "confirmed" },
      {
        status: "pending",
        $or: [
          { isPaid: true },
          { createdAt: { $gte: tenMinsAgo } }
        ]
      }
    ]
  };

  if (excludeBookingId) {
    query._id = { $ne: excludeBookingId };
  }

  let dbQuery = Booking.findOne(query).select("_id checkIn checkOut status isPaid createdAt");
  if (session) {
    dbQuery = dbQuery.session(session);
  }
  return await dbQuery;
};

// Helper to clean up 10-minute old pending reservations & return active bookings
const getActiveListingBookings = async (listingId, excludeBookingId = null, session = null) => {
  const tenMinsAgo = getHoldCutoff();

  await expireStalePendingBookings(listingId, tenMinsAgo, session);

  const query = {
    listingId,
    $or: [
      { status: "confirmed" },
      {
        status: "pending",
        $or: [
          { isPaid: true },
          { createdAt: { $gte: tenMinsAgo } }
        ]
      }
    ]
  };
  if (excludeBookingId) {
    query._id = { $ne: excludeBookingId };
  }

  let dbQuery = Booking.find(query).select("checkIn checkOut status isPaid createdAt");
  if (session) {
    dbQuery = dbQuery.session(session);
  }
  return await dbQuery;
};

const calculatePricing = (checkIn, checkOut, pricePerNight) => {
  const nights = Math.max(1, Math.ceil((new Date(checkOut) - new Date(checkIn)) / (1000 * 60 * 60 * 24)));
  const subtotal = nights * pricePerNight;
  const taxes = subtotal * 0.18;
  const total = subtotal + taxes;
  return { nights, subtotal, taxes, total };
};

module.exports.HOLD_DURATION_MS = HOLD_DURATION_MS;
module.exports.getHoldCutoff = getHoldCutoff;
module.exports.acquireListingBookingLock = acquireListingBookingLock;
module.exports.expireStalePendingBookings = expireStalePendingBookings;
module.exports.findOverlappingBooking = findOverlappingBooking;
module.exports.getActiveListingBookings = getActiveListingBookings;

// Create Booking (transactional with listing-document write serialization)
module.exports.createBooking = async (req, res) => {
  const { listingId, checkIn, checkOut, guests, guestName, guestEmail, guestPhone, message } = req.body;

  if (!mongoose.Types.ObjectId.isValid(listingId)) {
    req.flash("error", "Listing not found!");
    return res.redirect("/listings");
  }

  const dIn = new Date(checkIn);
  const dOut = new Date(checkOut);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (Number.isNaN(dIn.getTime()) || Number.isNaN(dOut.getTime())) {
    req.flash("error", "Please provide valid check-in and check-out dates!");
    return res.redirect(`/listings/${listingId}`);
  }

  if (dIn < today) {
    req.flash("error", "Check-in date cannot be in the past!");
    return res.redirect(`/listings/${listingId}`);
  }

  if (dOut <= dIn) {
    req.flash("error", "Check-out date must be after check-in date!");
    return res.redirect(`/listings/${listingId}`);
  }

  try {
    const booking = await withTransaction(async (session) => {
      // 1. Serialize all concurrent booking operations on this listing document
      const listing = await acquireListingBookingLock(listingId, session);
      if (!listing) {
        throw new TransactionAbortError("LISTING_NOT_FOUND", "Listing not found!");
      }

      // Prevent listing owners from booking their own listing
      if (listing.owner.equals(req.user._id)) {
        throw new TransactionAbortError("OWN_LISTING", "You cannot book your own listing! ❌");
      }

      // 2. Clean up expired 10-minute holds inside the same transaction
      const tenMinsAgo = getHoldCutoff();
      await expireStalePendingBookings(listingId, tenMinsAgo, session);

      // 3. Half-open overlap check inside the same transaction
      const overlappingBooking = await findOverlappingBooking({
        listingId,
        checkIn: dIn,
        checkOut: dOut,
        session,
        tenMinsAgo
      });

      if (overlappingBooking) {
        throw new TransactionAbortError(
          "OVERLAP",
          "Selected dates overlap with an existing booking or active 10-minute hold. Please choose available dates!"
        );
      }

      // 4. Calculate price strictly on server
      const { total: totalPrice } = calculatePricing(dIn, dOut, listing.price);

      // 5. Create booking inside the same transaction
      const newBooking = new Booking({
        listingId,
        userId: req.user._id,
        checkIn: dIn,
        checkOut: dOut,
        guests,
        totalPrice,
        guestName,
        guestEmail,
        guestPhone,
        message
      });

      await newBooking.save({ session });
      return newBooking;
    });

    // STEP 1 -> STEP 2: Redirect directly to Review Reservation page
    return res.redirect(`/bookings/review/${booking._id}`);
  } catch (err) {
    if (err.isTransactionAbort) {
      req.flash("error", err.message);
      if (err.code === "LISTING_NOT_FOUND") {
        return res.redirect("/listings");
      }
      return res.redirect(`/listings/${listingId}`);
    }

    if (err.code === "TRANSACTION_RETRY_EXHAUSTED") {
      req.flash("error", "High booking activity on this listing. Please try reserving again!");
      return res.redirect(`/listings/${listingId}`);
    }

    throw err;
  }
};

// Booking Summary & Payment
module.exports.getBookingSummary = async (req, res) => {
  const booking = await Booking.findById(req.params.id).populate("listingId");

  if (!booking) {
    req.flash("error", "Booking not found");
    return res.redirect("/dashboard");
  }

  if (booking.isPaid || booking.status === "confirmed") {
    req.flash("info", "This booking is already paid and confirmed.");
    return res.redirect(`/bookings/${booking._id}`);
  }

  // Prevent listing owners from booking their own listing
  if (booking.listingId && booking.listingId.owner.equals(req.user._id)) {
    req.flash("error", "You cannot book your own listing! ❌");
    return res.redirect(`/listings/${booking.listingId._id}`);
  }

  // Mandatory check: Must fill guest info / review reservation first!
  if (!booking.guestName || !booking.guestEmail || !booking.guestPhone) {
    req.flash("error", "Please review your reservation and fill guest details first.");
    return res.redirect(`/bookings/review/${booking._id}`);
  }

  const listing = booking.listingId;
  if (!listing) {
    req.flash("error", "Listing for this booking no longer exists.");
    return res.redirect("/dashboard");
  }

  const { nights, subtotal, taxes, total } = calculatePricing(booking.checkIn, booking.checkOut, listing.price);

  res.render("listings/booking-summary", {
    booking,
    listing,
    checkIn: new Date(booking.checkIn).toDateString(),
    checkOut: new Date(booking.checkOut).toDateString(),
    guests: booking.guests,
    nights,
    pricePerNight: listing.price,
    subtotal,
    taxes,
    total
  });
};

module.exports.updateBooking = async (req, res) => {
  const { id } = req.params;
  const { checkIn, checkOut, guests } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    req.flash("error", "Booking not found");
    return res.redirect("/dashboard");
  }

  const dIn = new Date(checkIn);
  const dOut = new Date(checkOut);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (Number.isNaN(dIn.getTime()) || Number.isNaN(dOut.getTime())) {
    req.flash("error", "Please provide valid check-in and check-out dates");
    return res.redirect(`/bookings/booking-summary/${id}`);
  }

  if (dIn < today) {
    req.flash("error", "Check-in date cannot be in the past!");
    return res.redirect(`/bookings/booking-summary/${id}`);
  }

  if (dOut <= dIn) {
    req.flash("error", "Check-out date must be after check-in date");
    return res.redirect(`/bookings/booking-summary/${id}`);
  }

  if (guests !== undefined && (Number.isNaN(Number(guests)) || Number(guests) < 1 || Number(guests) > 10)) {
    req.flash("error", "Guests must be between 1 and 10");
    return res.redirect(`/bookings/booking-summary/${id}`);
  }

  try {
    const updatedBooking = await withTransaction(async (session) => {
      const initialBooking = await Booking.findById(id).select("listingId").session(session);
      if (!initialBooking) {
        throw new TransactionAbortError("BOOKING_NOT_FOUND", "Booking not found");
      }

      // 1. Serialize concurrent modifications on the shared listing document
      const listing = await acquireListingBookingLock(initialBooking.listingId, session);
      if (!listing) {
        throw new TransactionAbortError("LISTING_NOT_FOUND", "Listing not found!");
      }

      // 2. Re-read booking state after acquiring listing lock
      const booking = await Booking.findById(id).session(session);
      if (!booking) {
        throw new TransactionAbortError("BOOKING_NOT_FOUND", "Booking not found");
      }

      if (booking.isPaid || booking.status === "confirmed") {
        throw new TransactionAbortError(
          "ALREADY_CONFIRMED",
          "This booking is already paid and confirmed.",
          { bookingId: booking._id }
        );
      }

      if (!booking.userId || !booking.userId.equals(req.user._id)) {
        throw new TransactionAbortError(
          "UNAUTHORIZED",
          "You are not authorized to update this booking."
        );
      }

      if (listing.owner.equals(req.user._id)) {
        throw new TransactionAbortError(
          "OWN_LISTING",
          "You cannot book your own listing! ❌",
          { listingId: listing._id }
        );
      }

      // 3. Expire stale holds and ensure this booking is still an active pending hold
      const tenMinsAgo = getHoldCutoff();
      await expireStalePendingBookings(listing._id, tenMinsAgo, session);

      if (booking.status !== "pending" || (booking.createdAt && booking.createdAt < tenMinsAgo)) {
        if (booking.status === "pending" && !booking.isPaid) {
          booking.status = "cancelled";
          await booking.save({ session });
        }
        throw new TransactionAbortError(
          "EXPIRED",
          "Your 10-minute reservation hold has expired. Please select dates again.",
          { listingId: listing._id }
        );
      }

      // 4. Half-open overlap check inside transaction (exclude this booking)
      const overlappingBooking = await findOverlappingBooking({
        listingId: listing._id,
        checkIn: dIn,
        checkOut: dOut,
        excludeBookingId: booking._id,
        session,
        tenMinsAgo
      });

      if (overlappingBooking) {
        throw new TransactionAbortError(
          "OVERLAP",
          "Selected dates overlap with an existing booking or active 10-minute hold. Please choose available dates!"
        );
      }

      booking.checkIn = dIn;
      booking.checkOut = dOut;
      if (guests !== undefined) {
        booking.guests = Number(guests);
      }

      const { total } = calculatePricing(booking.checkIn, booking.checkOut, listing.price);
      booking.totalPrice = total;

      await booking.save({ session });
      return booking;
    });

    req.flash("success", "Booking updated successfully!");
    return res.redirect(`/bookings/booking-summary/${updatedBooking._id}`);
  } catch (err) {
    if (err.isTransactionAbort) {
      if (err.code === "ALREADY_CONFIRMED") {
        req.flash("info", err.message);
        return res.redirect(`/bookings/${err.meta.bookingId}`);
      }
      req.flash("error", err.message);
      if (err.code === "UNAUTHORIZED" || err.code === "BOOKING_NOT_FOUND" || err.code === "LISTING_NOT_FOUND") {
        return res.redirect("/dashboard");
      }
      if (err.code === "OWN_LISTING" || err.code === "EXPIRED") {
        return res.redirect(`/listings/${err.meta.listingId}`);
      }
      return res.redirect(`/bookings/booking-summary/${id}`);
    }

    if (err.code === "TRANSACTION_RETRY_EXHAUSTED") {
      req.flash("error", "High booking activity on this listing. Please try updating again!");
      return res.redirect(`/bookings/booking-summary/${id}`);
    }

    throw err;
  }
};

module.exports.getReviewPage = async (req, res) => {
  const { id } = req.params;
  const booking = await Booking.findById(id).populate("listingId");

  if (!booking || !booking.listingId) {
    req.flash("error", "Booking not found");
    return res.redirect("/dashboard");
  }

  if (booking.isPaid || booking.status === "confirmed") {
    req.flash("info", "This booking is already paid and confirmed.");
    return res.redirect(`/bookings/${booking._id}`);
  }

  // Prevent listing owners from booking their own listing
  if (booking.listingId && booking.listingId.owner.equals(req.user._id)) {
    req.flash("error", "You cannot book your own listing! ❌");
    return res.redirect(`/listings/${booking.listingId._id}`);
  }

  const activeBookings = await getActiveListingBookings(booking.listingId._id, booking._id);

  const { nights, subtotal, taxes, total } = calculatePricing(
    booking.checkIn,
    booking.checkOut,
    booking.listingId.price
  );

  res.render("bookings/review", {
    booking,
    nights,
    subtotal,
    taxes,
    total,
    existingBookings: activeBookings
  });
};

module.exports.confirmBooking = async (req, res) => {
  const { bookingId, checkIn, checkOut, guests, guestName, guestEmail, guestPhone, message } = req.body;

  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    req.flash("error", "Booking not found");
    return res.redirect("/dashboard");
  }

  let parsedIn = null;
  let parsedOut = null;

  if (checkIn && checkOut) {
    parsedIn = new Date(checkIn);
    parsedOut = new Date(checkOut);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (Number.isNaN(parsedIn.getTime()) || Number.isNaN(parsedOut.getTime())) {
      req.flash("error", "Please provide valid check-in and check-out dates!");
      return res.redirect(`/bookings/review/${bookingId}`);
    }

    if (parsedIn < today) {
      req.flash("error", "Check-in date cannot be in the past!");
      return res.redirect(`/bookings/review/${bookingId}`);
    }

    if (parsedOut <= parsedIn) {
      req.flash("error", "Check-out date must be after check-in date!");
      return res.redirect(`/bookings/review/${bookingId}`);
    }
  }

  if (guests !== undefined && (Number.isNaN(Number(guests)) || Number(guests) < 1 || Number(guests) > 10)) {
    req.flash("error", "Guests must be between 1 and 10");
    return res.redirect(`/bookings/review/${bookingId}`);
  }

  try {
    const total = await withTransaction(async (session) => {
      const initialBooking = await Booking.findById(bookingId).select("listingId").session(session);
      if (!initialBooking) {
        throw new TransactionAbortError("BOOKING_NOT_FOUND", "Booking not found");
      }

      // 1. Serialize concurrent booking updates on the listing document
      const listing = await acquireListingBookingLock(initialBooking.listingId, session);
      if (!listing) {
        throw new TransactionAbortError("BOOKING_NOT_FOUND", "Booking not found");
      }

      // 2. Re-read booking state after acquiring listing lock
      const booking = await Booking.findById(bookingId).session(session);
      if (!booking) {
        throw new TransactionAbortError("BOOKING_NOT_FOUND", "Booking not found");
      }

      if (booking.isPaid || booking.status === "confirmed") {
        throw new TransactionAbortError(
          "ALREADY_CONFIRMED",
          "This booking is already paid and confirmed.",
          { bookingId: booking._id }
        );
      }

      if (!booking.userId || !booking.userId.equals(req.user._id)) {
        throw new TransactionAbortError(
          "UNAUTHORIZED",
          "You are not authorized to confirm this booking."
        );
      }

      if (listing.owner.equals(req.user._id)) {
        throw new TransactionAbortError(
          "OWN_LISTING",
          "You cannot book your own listing! ❌",
          { listingId: listing._id }
        );
      }

      // 3. Expire stale holds inside transaction and prevent resurrecting cancelled/expired holds
      const tenMinsAgo = getHoldCutoff();
      await expireStalePendingBookings(listing._id, tenMinsAgo, session);

      if (booking.status !== "pending" || (booking.createdAt && booking.createdAt < tenMinsAgo)) {
        if (booking.status === "pending" && !booking.isPaid) {
          booking.status = "cancelled";
          await booking.save({ session });
        }
        throw new TransactionAbortError(
          "EXPIRED",
          "Your 10-minute reservation hold has expired. Please select dates again.",
          { listingId: listing._id }
        );
      }

      const targetCheckIn = parsedIn || booking.checkIn;
      const targetCheckOut = parsedOut || booking.checkOut;

      // 4. Half-open overlap check inside transaction (always verify, excluding self)
      const overlappingBooking = await findOverlappingBooking({
        listingId: listing._id,
        checkIn: targetCheckIn,
        checkOut: targetCheckOut,
        excludeBookingId: booking._id,
        session,
        tenMinsAgo
      });

      if (overlappingBooking) {
        throw new TransactionAbortError(
          "OVERLAP",
          "Selected dates overlap with an existing booking or active 10-minute hold. Please choose available dates!"
        );
      }

      booking.checkIn = targetCheckIn;
      booking.checkOut = targetCheckOut;
      if (guests !== undefined) {
        booking.guests = Number(guests);
      }

      // 5. Recalculate price strictly on server
      const { total: calculatedTotal } = calculatePricing(booking.checkIn, booking.checkOut, listing.price);

      booking.totalPrice = calculatedTotal;
      booking.guestName = guestName;
      booking.guestEmail = guestEmail;
      booking.guestPhone = guestPhone;
      booking.message = message;
      booking.status = "pending";

      await booking.save({ session });
      return calculatedTotal;
    });

    // Directly navigate to payment gateway!
    return res.redirect(`/payments/mock-gateway?bookingId=${bookingId}&amount=${total.toFixed(2)}`);
  } catch (err) {
    if (err.isTransactionAbort) {
      if (err.code === "ALREADY_CONFIRMED") {
        req.flash("info", err.message);
        return res.redirect(`/bookings/${err.meta.bookingId}`);
      }
      req.flash("error", err.message);
      if (err.code === "UNAUTHORIZED" || err.code === "BOOKING_NOT_FOUND") {
        return res.redirect("/dashboard");
      }
      if (err.code === "OWN_LISTING" || err.code === "EXPIRED") {
        return res.redirect(`/listings/${err.meta.listingId}`);
      }
      return res.redirect(`/bookings/review/${bookingId}`);
    }

    if (err.code === "TRANSACTION_RETRY_EXHAUSTED") {
      req.flash("error", "High booking activity on this listing. Please try again!");
      return res.redirect(`/bookings/review/${bookingId}`);
    }

    throw err;
  }
};

// Show booking details
module.exports.showBooking = async (req, res) => {
  const booking = await Booking.findById(req.params.id)
    .populate('listingId')
    .populate('userId')
    .populate('paymentId');

  if (!booking) {
    req.flash("error", "Booking not found");
    return res.redirect("/dashboard");
  }

  res.render('bookings/show', { booking });
};

module.exports.deleteBooking = async (req, res) => {
  req.flash("error", "Bookings cannot be deleted once created.");
  return res.redirect("/dashboard");
};
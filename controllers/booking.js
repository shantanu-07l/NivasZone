const Listing = require("../models/listing");
const Booking = require("../models/booking");
const Payment = require("../models/payment");

// Helper to clean up 10-minute old pending reservations & return active bookings
const getActiveListingBookings = async (listingId, excludeBookingId = null) => {
  const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000);

  // Auto-cancel pending bookings older than 10 minutes that were not paid
  await Booking.updateMany(
    {
      listingId,
      status: "pending",
      isPaid: false,
      createdAt: { $lt: tenMinsAgo }
    },
    { $set: { status: "cancelled" } }
  );

  const query = {
    listingId,
    status: { $ne: "cancelled" }
  };
  if (excludeBookingId) {
    query._id = { $ne: excludeBookingId };
  }

  return await Booking.find(query).select("checkIn checkOut status isPaid createdAt");
};

module.exports.getActiveListingBookings = getActiveListingBookings;

// Create Booking
module.exports.createBooking = async (req, res) => {
  const { listingId, checkIn, checkOut, guests, guestName, guestEmail, guestPhone, message } = req.body;

  const dIn = new Date(checkIn);
  const dOut = new Date(checkOut);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (dIn < today) {
    req.flash("error", "Check-in date cannot be in the past!");
    return res.redirect(`/listings/${listingId}`);
  }

  if (dOut <= dIn) {
    req.flash("error", "Check-out date must be after check-in date!");
    return res.redirect(`/listings/${listingId}`);
  }

  const listing = await Listing.findById(listingId);
  if (!listing) {
    req.flash("error", "Listing not found!");
    return res.redirect("/listings");
  }

  // Prevent listing owners from booking their own listing
  if (listing.owner.equals(req.user._id)) {
    req.flash("error", "You cannot book your own listing! ❌");
    return res.redirect(`/listings/${listingId}`);
  }

  // Check overlap against active bookings (clean up >10m pending first)
  const activeBookings = await getActiveListingBookings(listingId);
  const hasOverlap = activeBookings.some(b => {
    const bIn = new Date(b.checkIn);
    const bOut = new Date(b.checkOut);
    return dIn <= bOut && dOut >= bIn;
  });

  if (hasOverlap) {
    req.flash("error", "Selected dates overlap with an existing booking or active 10-minute hold. Please choose available dates!");
    return res.redirect(`/listings/${listingId}`);
  }

  const nights = Math.max(1, Math.ceil((dOut - dIn) / (1000 * 60 * 60 * 24)));
  const subtotal = nights * listing.price;
  const taxes = subtotal * 0.18;
  const totalPrice = subtotal + taxes;

  const booking = new Booking({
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

  await booking.save();
  // STEP 1 -> STEP 2: Redirect directly to Review Reservation page
  res.redirect(`/bookings/review/${booking._id}`);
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

  const nights = Math.max(1, Math.ceil((new Date(booking.checkOut) - new Date(booking.checkIn)) / (1000 * 60 * 60 * 24)));
  const subtotal = nights * listing.price;
  const taxes = subtotal * 0.18;
  const total = subtotal + taxes;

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

  if (new Date(checkOut) <= new Date(checkIn)) {
    req.flash("error", "Check-out date must be after check-in date");
    return res.redirect(`/bookings/booking-summary/${id}`);
  }

  const booking = await Booking.findById(id).populate("listingId");
  if (!booking) {
    req.flash("error", "Booking not found");
    return res.redirect("/dashboard");
  }

  if (booking.isPaid || booking.status === "confirmed") {
    req.flash("info", "This booking is already paid and confirmed.");
    return res.redirect(`/bookings/${booking._id}`);
  }

  booking.checkIn = new Date(checkIn);
  booking.checkOut = new Date(checkOut);
  booking.guests = guests;

  const nights = Math.max(1, Math.ceil((booking.checkOut - booking.checkIn) / (1000 * 60 * 60 * 24)));
  const subtotal = nights * booking.listingId.price;
  const taxes = subtotal * 0.18;
  const total = subtotal + taxes;

  booking.totalPrice = total;
  await booking.save();
  req.flash("success", "Booking updated successfully!");
  res.redirect(`/bookings/booking-summary/${booking._id}`);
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

  const diffTime = Math.abs(new Date(booking.checkOut) - new Date(booking.checkIn));
  const nights = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));

  const pricePerNight = booking.listingId.price;
  const subtotal = nights * pricePerNight;
  const taxes = subtotal * 0.18;
  const total = subtotal + taxes;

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
  const booking = await Booking.findById(bookingId).populate("listingId");
  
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

  // Update checkIn & checkOut if provided
  if (checkIn && checkOut) {
    const dIn = new Date(checkIn);
    const dOut = new Date(checkOut);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (dIn < today) {
      req.flash("error", "Check-in date cannot be in the past!");
      return res.redirect(`/bookings/review/${bookingId}`);
    }

    if (dOut <= dIn) {
      req.flash("error", "Check-out date must be after check-in date!");
      return res.redirect(`/bookings/review/${bookingId}`);
    }

    const activeBookings = await getActiveListingBookings(booking.listingId._id, bookingId);
    const hasOverlap = activeBookings.some(b => {
      const bIn = new Date(b.checkIn);
      const bOut = new Date(b.checkOut);
      return dIn <= bOut && dOut >= bIn;
    });

    if (hasOverlap) {
      req.flash("error", "Selected dates overlap with an existing booking or active 10-minute hold. Please choose available dates!");
      return res.redirect(`/bookings/review/${bookingId}`);
    }

    booking.checkIn = dIn;
    booking.checkOut = dOut;
  }

  if (guests) {
    booking.guests = Number(guests);
  }

  // Recalculate price
  const nights = Math.max(1, Math.ceil((new Date(booking.checkOut) - new Date(booking.checkIn)) / (1000 * 60 * 60 * 24)));
  const subtotal = nights * booking.listingId.price;
  const taxes = subtotal * 0.18;
  const total = subtotal + taxes;

  booking.totalPrice = total;
  booking.guestName = guestName;
  booking.guestEmail = guestEmail;
  booking.guestPhone = guestPhone;
  booking.message = message;
  booking.status = "pending";

  await booking.save();
  
  // Directly navigate to payment gateway!
  res.redirect(`/payments/mock-gateway?bookingId=${bookingId}&amount=${total.toFixed(2)}`);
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
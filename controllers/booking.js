const Listing = require("../models/listing");
const Booking = require("../models/booking");
const Payment = require("../models/payment");

// Create Booking
module.exports.createBooking = async (req, res) => {
  const { listingId, checkIn, checkOut, guests, guestName, guestEmail, guestPhone, message } = req.body;

  if (new Date(checkOut) <= new Date(checkIn)) {
    req.flash("error", "Check-out date must be after check-in date!");
    return res.redirect(`/listings/${listingId}`);
  }

  const listing = await Listing.findById(listingId);
  if (!listing) {
    req.flash("error", "Listing not found!");
    return res.redirect("/listings");
  }

  const nights = Math.max(1, Math.ceil((new Date(checkOut) - new Date(checkIn)) / (1000 * 60 * 60 * 24)));
  const serviceFee = 3500;
  const totalPrice = (nights * listing.price) + serviceFee;

  const booking = new Booking({
    listingId,
    userId: req.user._id,
    checkIn,
    checkOut,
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
  const taxes = subtotal * 0.053;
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

  booking.checkIn = new Date(checkIn);
  booking.checkOut = new Date(checkOut);
  booking.guests = guests;

  const nights = Math.max(1, Math.ceil((booking.checkOut - booking.checkIn) / (1000 * 60 * 60 * 24)));
  const subtotal = nights * booking.listingId.price;
  const serviceFee = 3500;
  const total = subtotal + serviceFee;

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

  const diffTime = Math.abs(new Date(booking.checkOut) - new Date(booking.checkIn));
  const nights = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));

  const pricePerNight = booking.listingId.price;
  const subtotal = nights * pricePerNight;
  const serviceFee = 3500;
  const total = subtotal + serviceFee;

  res.render("bookings/review", {
    booking,
    nights,
    subtotal,
    total,
    serviceFee
  });
};

module.exports.confirmBooking = async (req, res) => {
  const { bookingId, checkIn, checkOut, guests, guestName, guestEmail, guestPhone, message } = req.body;
  const booking = await Booking.findById(bookingId).populate("listingId");
  
  if (!booking || !booking.listingId) {
    req.flash("error", "Booking not found");
    return res.redirect("/dashboard");
  }

  // Update checkIn & checkOut if provided
  if (checkIn && checkOut) {
    const dIn = new Date(checkIn);
    const dOut = new Date(checkOut);
    if (dOut <= dIn) {
      req.flash("error", "Check-out date must be after check-in date!");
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
  const serviceFee = 3500;
  const total = subtotal + serviceFee;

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
  const { id } = req.params;
  const booking = await Booking.findById(id);

  if (!booking) {
    req.flash("error", "Booking not found");
    return res.redirect("/dashboard");
  }

  if (booking.userId && !booking.userId.equals(req.user._id)) {
    req.flash("error", "Not authorized to delete this booking");
    return res.redirect("/dashboard");
  }

  await Payment.deleteMany({ bookingId: id });
  await Booking.findOneAndDelete({ _id: id });

  req.flash("success", "Booking deleted successfully");
  res.redirect("/dashboard");
};
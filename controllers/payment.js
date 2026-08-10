const Payment = require("../models/payment");
const Booking = require("../models/booking");
const NotificationService = require("../services/notification.service");

// ==============================
// SHOW MOCK PAYMENT GATEWAY
// ==============================
module.exports.showGateway = (req, res) => {
  const { bookingId, amount } = req.query;
  res.render("payments/mock-gateway", { bookingId, amount });
};

// ==============================
// PAYMENT SUCCESS
// ==============================
module.exports.paymentSuccess = async (req, res) => {
  try {
    const { bookingId, upiId, cardNumber, amount } = req.body;

    console.log("✅ paymentSuccess route triggered", req.body);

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

    const payment = await Payment.create({
      bookingId,
      method: upiId ? "upi" : "card",
      upiId,
      cardNumber,
      amount,
      status: "failure",
    });

    await Booking.findByIdAndUpdate(
      bookingId,
      {
        status: "cancelled",
        isPaid: false,
        paymentId: payment._id,
      },
      {
        returnDocument: "after",
      }
    );

    const booking = await Booking.findById(bookingId)
      .populate({
        path: "listingId",
        select: "title owner",
      });

    if (!booking) {
      req.flash("error", "Booking not found.");
      return res.redirect("/listings");
    }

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
const Notification = require("../models/notification");
const Listing = require("../models/listing");
const { sendNotification } = require("../socket/socket");

const createBookingNotification = async ({
  booking,
  payment,
  senderId,
}) => {
  try {
    // Fetch listing with owner
    const listing = await Listing.findById(booking.listingId).populate(
      "owner",
      "username"
    );

    if (!listing) {
      throw new Error("Listing not found");
    }

    if (!listing.owner) {
      throw new Error("Listing owner not found");
    }

    // Don't notify yourself
    if (listing.owner._id.equals(senderId)) {
      return null;
    }

    // Determine guest name safely
    const guestName =
      booking.guestName?.trim() ||
      booking.userId?.username ||
      "A guest";

    // Create notification
    const notification = await Notification.create({
      receiver: listing.owner._id,
      sender: senderId,

      listing: listing._id,
      booking: booking._id,
      payment: payment._id,

      type: "BOOKING_CONFIRMED",

      title: "New Booking Received",

      message: `${guestName} booked your "${listing.title}" listing.`,

      metadata: {
        guestCount: booking.guests,
        amount: payment.amount,
        paymentMethod: payment.method,
      },
    });

    console.log("========== Notification ==========");
    console.log("Guest:", guestName);
    console.log("Listing:", listing.title);
    console.log("Receiver:", listing.owner.username);
    console.log("==================================");

    // Send realtime notification
    sendNotification(listing.owner._id, {
      _id: notification._id,
      title: notification.title,
      message: notification.message,
      listing: notification.listing,
      sender: notification.sender,
      isRead: notification.isRead,
      createdAt: notification.createdAt,
    });

    return notification;
  } catch (err) {
    // Duplicate confirmation notification already exists (idempotent retry)
    if (err && err.code === 11000) {
      return null;
    }
    console.error("Notification Error:", err);
    return null;
  }
};

module.exports = {
  createBookingNotification,
};
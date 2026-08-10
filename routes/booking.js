const express = require("express");
const router = express.Router();
const bookingController = require("../controllers/booking");
const { isLoggedIn, validateBooking, validateGuestInfo } = require("../middleware.js");
const {bookingLimiter}=require("../middleware/rateLimiter.js");
const wrapAsync = require("../utils/wrapAsync.js");

// Create booking
router.post("/create", isLoggedIn, bookingLimiter, validateBooking, wrapAsync(bookingController.createBooking));

// Summary
router.get("/booking-summary/:id", isLoggedIn, wrapAsync(bookingController.getBookingSummary));

// Update booking (dates/guests)
router.post("/update/:id", isLoggedIn, wrapAsync(bookingController.updateBooking));

// Review page open
router.get("/review/:id", isLoggedIn, wrapAsync(bookingController.getReviewPage));

// Confirm booking / save guest info
router.post("/confirm-booking", isLoggedIn, validateGuestInfo, wrapAsync(bookingController.confirmBooking));

// Show booking details
router.get('/:id', isLoggedIn, wrapAsync(bookingController.showBooking));

// Delete booking
router.delete("/:id", isLoggedIn, wrapAsync(bookingController.deleteBooking));

module.exports = router;
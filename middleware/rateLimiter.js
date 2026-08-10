const rateLimit = require("express-rate-limit");

// ==============================
// GLOBAL LIMITER (all routes)
// ==============================
module.exports.globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000,
  message: "Too many requests from this IP, please try again after 15 minutes.",
  standardHeaders: true,
  legacyHeaders: false,
});

// ==============================
// AUTH LIMITER (login, signup, verify-otp)
// ==============================
module.exports.authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: "Too many authentication attempts, please try again after 15 minutes.",
  standardHeaders: true,
  legacyHeaders: false,
});

// ==============================
// OTP LIMITER (resend-otp only)
// ==============================
module.exports.otpLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 2,
  message: "Too many OTP requests, please wait 1 minute before trying again.",
  standardHeaders: true,
  legacyHeaders: false,
});

// ==============================
// PAYMENT LIMITER
// ==============================
module.exports.paymentLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  message: "Too many payment attempts, please try again after 15 minutes.",
  standardHeaders: true,
  legacyHeaders: false,
});

// ==============================
// BOOKING LIMITER
// ==============================
module.exports.bookingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: "Too many booking requests, please try again after 15 minutes.",
  standardHeaders: true,
  legacyHeaders: false,
});

// ==============================
// SEARCH LIMITER
// ==============================
module.exports.searchLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30,
  message: "Too many search requests, please slow down.",
  standardHeaders: true,
  legacyHeaders: false,
});

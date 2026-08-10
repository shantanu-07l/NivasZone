const express = require("express");
const router = express.Router();
const paymentController = require("../controllers/payment");
const { isLoggedIn } = require("../middleware.js");
const {paymentLimiter}=require("../middleware/rateLimiter.js");
const wrapAsync = require("../utils/wrapAsync.js");

router.post("/mock-checkout", isLoggedIn, (req, res) => {
  const { amount, bookingId } = req.body;
  res.redirect(`/payments/mock-gateway?bookingId=${bookingId}&amount=${amount}`);
});

router.get("/mock-gateway", isLoggedIn, paymentController.showGateway);

router.post("/mock-success", isLoggedIn, paymentLimiter, wrapAsync(paymentController.paymentSuccess));

router.post("/mock-failure", isLoggedIn, paymentLimiter, wrapAsync(paymentController.paymentFailure));

module.exports = router;
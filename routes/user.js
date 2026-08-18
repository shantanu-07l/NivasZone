const express=require("express");
const router=express.Router();

const wrapAsync = require("../utils/wrapAsync.js");
const passport=require("passport");
const {saveRedirectUrl,isLoggedIn,upload,validateSignup}=require("../middleware.js");
const {authLimiter,otpLimiter}=require("../middleware/rateLimiter.js");

const userController=require("../controllers/users.js");

router.route("/signup")
    .get(userController.rendersignupForm)
    .post(authLimiter, validateSignup, wrapAsync(userController.signup));

router.post("/verify-otp", authLimiter, wrapAsync(userController.verifyOTP));
router.post("/resend-otp", authLimiter, otpLimiter, wrapAsync(userController.resendOTP));

router.get("/verify-otp", (req, res) => {
    const { email } = req.query;
    const remainingSeconds = req.session.otpExpiry
        ? Math.max(0, Math.ceil((req.session.otpExpiry - Date.now()) / 1000))
        : 0;
    res.render("users/verify-otp.ejs", { email, remainingSeconds });
});

router.route("/login")
    .get(userController.renderLoginForm)
    .post(authLimiter, saveRedirectUrl, passport.authenticate("local",
    { failureRedirect:"/login",
    failureFlash:true,}), userController.login);

router.get("/logout", userController.logout);

router.get("/dashboard", isLoggedIn, userController.showDashboard);

// profile page
router.get("/profile", isLoggedIn, userController.renderProfile);

// update profile
router.post("/profile", 
 isLoggedIn,
 upload.single("avatar"), 
 wrapAsync(userController.updateProfile));

router.get("/recent", isLoggedIn, wrapAsync(userController.renderRecent));

module.exports=router;
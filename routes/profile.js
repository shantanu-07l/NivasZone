const express = require("express");
const router = express.Router();
const userController = require("../controllers/users.js");
const { isLoggedIn, upload } = require("../middleware.js");
const wrapAsync = require("../utils/wrapAsync.js");

router.get("/", isLoggedIn, userController.renderProfile);
router.post("/", isLoggedIn, upload.single("avatar"), wrapAsync(userController.updateProfile));
router.post("/update", isLoggedIn, upload.single("avatar"), wrapAsync(userController.updateProfile));

module.exports = router;
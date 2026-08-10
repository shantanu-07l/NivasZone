const express = require("express");
const router = express.Router();

const notificationController = require("../controllers/notification");
const { isLoggedIn } = require("../middleware.js");

// =======================================
// Get All Notifications
// =======================================

router.get(
  "/",
  isLoggedIn,
  notificationController.getNotifications
);

// =======================================
// Mark One Notification Read
// =======================================

router.patch(
  "/:id/read",
  isLoggedIn,
  notificationController.markAsRead
);

// =======================================
// Mark All Notifications Read
// =======================================

router.patch(
  "/read-all",
  isLoggedIn,
  notificationController.markAllRead
);

// =======================================
// Delete Notification
// =======================================

router.delete(
  "/:id",
  isLoggedIn,
  notificationController.deleteNotification
);

module.exports = router;
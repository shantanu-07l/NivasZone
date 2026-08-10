const Notification = require("../models/notification");

// ======================================
// Get All Notifications
// ======================================

module.exports.getNotifications = async (req, res) => {
  try {
    const notifications = await Notification.find({
      receiver: req.user._id,
    })
      .populate("sender", "username")
      .populate("listing", "title")
      .sort({ createdAt: -1 })
      .lean();

    return res.render("notifications/index", {
      notifications,
    });
  } catch (err) {
    console.error(err);
    req.flash("error", "Unable to load notifications.");
    return res.redirect("/listings");
  }
};

// ======================================
// Mark Single Notification Read
// ======================================

module.exports.markAsRead = async (req, res) => {
  try {
    const { id } = req.params;

    const notification = await Notification.findOneAndUpdate(
      {
        _id: id,
        receiver: req.user._id,
      },
      {
        isRead: true,
      },
      {
        new: true,
      }
    );

    if (!notification) {
      req.flash("error", "Notification not found.");
      return res.redirect("/notifications");
    }

    return res.redirect("/notifications");
  } catch (err) {
    console.error(err);
    req.flash("error", "Something went wrong.");
    return res.redirect("/notifications");
  }
};

// ======================================
// Mark All Notifications Read
// ======================================

module.exports.markAllRead = async (req, res) => {
  try {
    await Notification.updateMany(
      {
        receiver: req.user._id,
        isRead: false,
      },
      {
        isRead: true,
      }
    );

    req.flash("success", "All notifications marked as read.");
    return res.redirect("/notifications");
  } catch (err) {
    console.error(err);
    req.flash("error", "Unable to update notifications.");
    return res.redirect("/notifications");
  }
};

// ======================================
// Delete Notification
// ======================================

module.exports.deleteNotification = async (req, res) => {
  try {
    const { id } = req.params;

    const notification = await Notification.findOneAndDelete({
      _id: id,
      receiver: req.user._id,
    });

    if (!notification) {
      req.flash("error", "Notification not found.");
      return res.redirect("/notifications");
    }

    req.flash("success", "Notification deleted.");
    return res.redirect("/notifications");
  } catch (err) {
    console.error(err);
    req.flash("error", "Unable to delete notification.");
    return res.redirect("/notifications");
  }
};
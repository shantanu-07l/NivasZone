const socket = io();

socket.on("connect", () => {
    console.log("🟢 Connected:", socket.id);

    if (window.userId) {
        socket.emit("register", window.userId);
    }
});

socket.on("disconnect", () => {
    console.log("🔴 Disconnected");
});

// =====================================
// NEW NOTIFICATION RECEIVED
// =====================================
socket.on("new-notification", (notification) => {

    console.log("📩 New Notification:", notification);

    updateNotificationBadge();

    showNotificationToast(notification);

    addNotificationToPage(notification);

});

// =====================================
// UPDATE BELL BADGE
// =====================================
function updateNotificationBadge() {

    const badges = document.querySelectorAll(".notification-badge");

    if (badges.length > 0) {

        badges.forEach((badge) => {

            let count = parseInt(badge.innerText);

            if (isNaN(count)) count = 0;

            badge.innerText = count + 1;

        });

    } else {

        document.querySelectorAll(".notification-icon").forEach((icon) => {

            const badge = document.createElement("span");

            badge.className =
                "notification-badge position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger";

            badge.style.fontSize = "0.65rem";

            badge.innerText = "1";

            icon.appendChild(badge);

        });

    }

}

// =====================================
// TOAST
// =====================================
function showNotificationToast(notification) {

    const toast = document.createElement("div");

    toast.className = "notification-toast";

    toast.innerHTML = `
        <div class="toast-title">
            🔔 ${notification.title}
        </div>

        <div class="toast-message">
            ${notification.message}
        </div>
    `;

    document.body.appendChild(toast);

    setTimeout(() => {

        toast.classList.add("show");

    }, 100);

    setTimeout(() => {

        toast.classList.remove("show");

        setTimeout(() => {

            toast.remove();

        }, 300);

    }, 4000);

}

// =====================================
// LIVE UPDATE NOTIFICATION PAGE
// =====================================
function addNotificationToPage(notification) {

    const list = document.querySelector(".notification-list");

    if (!list) return;

    const card = document.createElement("div");

    card.className = "card shadow-sm mb-3";

    card.innerHTML = `

        <div class="card-body">

            <h6>${notification.title}</h6>

            <p class="mb-1">
                ${notification.message}
            </p>

            <small class="text-muted">
                Just now
            </small>

        </div>

    `;

    list.prepend(card);

}
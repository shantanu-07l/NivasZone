// socket/socket.js

const connectedUsers = new Map();

let io;

// Initialize Socket.IO
const initializeSocket = (socketIo) => {
    io = socketIo;

    io.on("connection", (socket) => {

        console.log("🟢 User Connected:", socket.id);

        // Register user
        socket.on("register", (userId) => {

            connectedUsers.set(userId.toString(), socket.id);

            console.log("Registered User:", userId);
        });

        socket.on("disconnect", () => {

            console.log("🔴 User Disconnected:", socket.id);

            for (const [userId, socketId] of connectedUsers.entries()) {

                if (socketId === socket.id) {
                    connectedUsers.delete(userId);
                    break;
                }
            }
        });

    });
};

// Send notification
const sendNotification = (receiverId, notification) => {

    const socketId = connectedUsers.get(receiverId.toString());

    if (socketId) {

        io.to(socketId).emit("new-notification", notification);

        console.log("Notification sent to:", receiverId);
    }
};

module.exports = {
    initializeSocket,
    sendNotification,
};
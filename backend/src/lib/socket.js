import { Server } from "socket.io";
import http from "http";
import express from "express";
import jwt from "jsonwebtoken";
import { corsOriginValidator } from "./cors.js";

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  path: "/socket.io",
  cors: {
    origin: corsOriginValidator,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

const MAX_ROOMS = 50;
const MAX_ROOM_PARTICIPANTS = 12;
const MAX_SHARE_CODES = 500;
const SHARE_CODE_TTL_MS = 15 * 60 * 1000;

const parseCookieToken = (cookieHeader = "", name = "jwt") => {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
};

io.use((socket, next) => {
  try {
    const token = parseCookieToken(socket.handshake.headers?.cookie, "jwt");
    if (token && process.env.JWT_SECRET) {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.userId = decoded?.userId ? String(decoded.userId) : null;
      socket.isAuthenticated = Boolean(socket.userId);
    } else {
      socket.userId = null;
      socket.isAuthenticated = false;
    }
  } catch {
    socket.userId = null;
    socket.isAuthenticated = false;
  }
  next();
});

const socketRateMap = new Map();
const checkSocketRate = (socketId, event, limit = 15, windowMs = 60000) => {
  const now = Date.now();
  const key = `${socketId}:${event}`;
  const entry = socketRateMap.get(key);
  if (!entry || now > entry.resetAt) {
    socketRateMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count += 1;
  return true;
};

const sanitizeTitle = (title) => {
  if (typeof title !== "string" || !title.trim()) return "Live Audio Room";
  return title.trim().slice(0, 60);
};

export function getReceiverSocketId(userId) {
  return userSocketMap[userId];
}

// used to store online users
const userSocketMap = {}; // {userId: socketId}
const socketUserMap = {}; // {socketId: userId} - needed for multi-tab presence bookkeeping
// used to store active live audio rooms
const roomsMap = {}; // { roomId: { roomId, title, hostId, createdAt, participants: { [socketId]: { socketId, userId, name, avatar, isMuted } } } }
// used to store active P2P share codes
const shareCodesMap = {}; // { code: { senderId, socketId, transferId, metadata } }

const isRoomHost = (room, socket) => !!room && room.hostSocketId === socket.id;

function getActiveRoomsList() {
  return Object.values(roomsMap).map((room) => ({
    roomId: room.roomId,
    title: room.title,
    hostId: room.hostId,
    isLocked: !!room.isLocked,
    participantCount: Object.keys(room.participants || {}).length,
    participants: Object.values(room.participants || {}).map((p) => ({
      socketId: p.socketId,
      name: p.name,
      avatar: p.avatar,
      isMuted: p.isMuted,
    })),
  }));
}

io.on("connection", (socket) => {
  console.log("A user connected", socket.id);

  // Only trust verified JWT userId from handshake cookie (never client query params)
  const userId = socket.isAuthenticated ? socket.userId : null;
  if (userId) {
    userSocketMap[userId] = socket.id;
    socketUserMap[socket.id] = userId;
  }

  // Send online users
  io.emit("getOnlineUsers", Object.keys(userSocketMap));
  // Send active audio rooms list
  socket.emit("active-rooms-list", getActiveRoomsList());

  // Room creation
  socket.on("create-room", ({ title, roomId }) => {
    if (!roomId || typeof roomId !== "string") return;
    if (!checkSocketRate(socket.id, "create-room", 10, 60000)) return;
    if (!roomsMap[roomId]) {
      if (Object.keys(roomsMap).length >= MAX_ROOMS) return;
      roomsMap[roomId] = {
        roomId: roomId.slice(0, 64),
        title: sanitizeTitle(title),
        hostId: userId || socket.id,
        hostSocketId: socket.id,
        isLocked: false,
        createdAt: new Date(),
        participants: {},
      };
    }
    io.emit("active-rooms-list", getActiveRoomsList());
  });

  // Fetch active rooms
  socket.on("get-active-rooms", () => {
    socket.emit("active-rooms-list", getActiveRoomsList());
  });

  // Join audio room
  socket.on("join-room", ({ roomId, user }) => {
    if (!roomId || typeof roomId !== "string") return;
    if (!checkSocketRate(socket.id, "join-room", 20, 60000)) return;

    // Check if room exists and is locked
    if (roomsMap[roomId] && roomsMap[roomId].isLocked) {
      const isHost =
        (userId && roomsMap[roomId].hostId === userId) ||
        roomsMap[roomId].hostSocketId === socket.id;
      if (!isHost) {
        socket.emit("room-locked-error", { message: "This audio room is locked by the host." });
        return;
      }
    }

    if (
      roomsMap[roomId] &&
      !roomsMap[roomId].participants[socket.id] &&
      Object.keys(roomsMap[roomId].participants).length >= MAX_ROOM_PARTICIPANTS
    ) {
      socket.emit("room-locked-error", {
        message: `This room is full (max ${MAX_ROOM_PARTICIPANTS} participants).`,
      });
      return;
    }

    socket.join(roomId);

    if (!roomsMap[roomId]) {
      if (Object.keys(roomsMap).length >= MAX_ROOMS) return;
      roomsMap[roomId] = {
        roomId: roomId.slice(0, 64),
        title: "Live Audio Room",
        hostId: userId || socket.id,
        hostSocketId: socket.id,
        isLocked: false,
        createdAt: new Date(),
        participants: {},
      };
    } else if (userId && roomsMap[roomId].hostId === userId) {
      // The host may rejoin from a different tab/device after creating the room.
      roomsMap[roomId].hostSocketId = socket.id;
    }

    const participantInfo = {
      socketId: socket.id,
      userId: userId || socket.id,
      name:
        typeof (user?.fullName || user?.name) === "string"
          ? (user.fullName || user.name).trim().slice(0, 50)
          : "Guest Participant",
      avatar: typeof user?.profilePic === "string" ? user.profilePic : "/avatar.png",
      isMuted: false,
    };

    roomsMap[roomId].participants[socket.id] = participantInfo;

    // Send existing peers in room to newly joined user
    const existingParticipants = Object.values(roomsMap[roomId].participants).filter(
      (p) => p.socketId !== socket.id
    );
    socket.emit("room-users", {
      roomId,
      title: roomsMap[roomId].title,
      hostId: roomsMap[roomId].hostId,
      isLocked: roomsMap[roomId].isLocked,
      users: existingParticipants,
    });

    // Notify existing peers in room about new user
    socket.to(roomId).emit("user-connected", participantInfo);

    io.emit("active-rooms-list", getActiveRoomsList());
  });

  // WebRTC Signaling: relay SDP offer
  socket.on("offer", ({ targetSocketId, offer }) => {
    if (targetSocketId) {
      io.to(targetSocketId).emit("offer", {
        callerSocketId: socket.id,
        offer,
      });
    }
  });

  // WebRTC Signaling: relay SDP answer
  socket.on("answer", ({ targetSocketId, answer }) => {
    if (targetSocketId) {
      io.to(targetSocketId).emit("answer", {
        callerSocketId: socket.id,
        answer,
      });
    }
  });

  // WebRTC Signaling: relay ICE candidate
  socket.on("ice-candidate", ({ targetSocketId, candidate }) => {
    if (targetSocketId) {
      io.to(targetSocketId).emit("ice-candidate", {
        callerSocketId: socket.id,
        candidate,
      });
    }
  });

  // Toggle Mute event
  socket.on("toggle-mute", ({ roomId, isMuted }) => {
    if (roomId && roomsMap[roomId] && roomsMap[roomId].participants[socket.id]) {
      roomsMap[roomId].participants[socket.id].isMuted = isMuted;
      io.to(roomId).emit("user-mute-toggled", {
        socketId: socket.id,
        isMuted,
      });
      io.emit("active-rooms-list", getActiveRoomsList());
    }
  });

  // --- HOST CONTROLS ---

  // Host: Mute all non-host participants
  socket.on("host-mute-all", ({ roomId }) => {
    if (roomId && roomsMap[roomId]) {
      if (!isRoomHost(roomsMap[roomId], socket)) {
        socket.emit("host-action-denied", { message: "Only the room host can mute all participants." });
        return;
      }
      Object.keys(roomsMap[roomId].participants).forEach((peerSocketId) => {
        if (peerSocketId !== socket.id) {
          roomsMap[roomId].participants[peerSocketId].isMuted = true;
        }
      });
      io.to(roomId).emit("host-muted-all-peers");
      io.emit("active-rooms-list", getActiveRoomsList());
    }
  });

  // Host: Toggle Lock Room
  socket.on("host-toggle-lock", ({ roomId, isLocked }) => {
    if (roomId && roomsMap[roomId]) {
      if (!isRoomHost(roomsMap[roomId], socket)) {
        socket.emit("host-action-denied", { message: "Only the room host can lock the room." });
        return;
      }
      roomsMap[roomId].isLocked = isLocked;
      io.to(roomId).emit("room-lock-toggled", { isLocked });
      io.emit("active-rooms-list", getActiveRoomsList());
    }
  });

  // Host: Rename Room Title
  socket.on("host-rename-room", ({ roomId, newTitle }) => {
    if (roomId && roomsMap[roomId] && typeof newTitle === "string" && newTitle.trim()) {
      if (!isRoomHost(roomsMap[roomId], socket)) {
        socket.emit("host-action-denied", { message: "Only the room host can rename the room." });
        return;
      }
      roomsMap[roomId].title = newTitle.trim();
      io.to(roomId).emit("room-title-updated", { title: newTitle.trim() });
      io.emit("active-rooms-list", getActiveRoomsList());
    }
  });

  // Host: End Room Session for everyone
  socket.on("host-end-room", ({ roomId }) => {
    if (roomId && roomsMap[roomId]) {
      if (!isRoomHost(roomsMap[roomId], socket)) {
        socket.emit("host-action-denied", { message: "Only the room host can end the room." });
        return;
      }
      io.to(roomId).emit("room-ended", { message: "The host has ended the audio room." });
      delete roomsMap[roomId];
      io.emit("active-rooms-list", getActiveRoomsList());
    }
  });

  // Leave room event
  socket.on("leave-room", ({ roomId }) => {
    if (roomId && roomsMap[roomId]) {
      socket.leave(roomId);
      delete roomsMap[roomId].participants[socket.id];
      socket.to(roomId).emit("user-disconnected", { socketId: socket.id });

      if (Object.keys(roomsMap[roomId].participants).length === 0) {
        delete roomsMap[roomId];
      }
      io.emit("active-rooms-list", getActiveRoomsList());
    }
  });

  // WebRTC Peer-to-Peer File Transfer Signaling Relay
  socket.on("file-transfer-signal", ({ receiverId, targetSocketId, signal }) => {
    const destSocketId = targetSocketId || getReceiverSocketId(receiverId);
    if (destSocketId) {
      io.to(destSocketId).emit("file-transfer-signal", {
        senderId: userId,
        senderSocketId: socket.id,
        signal,
      });
    }
  });

  // Share Code Handshake Registry
  socket.on("register-share-code", ({ code, transferId, metadata, senderName, senderAvatar }) => {
    if (!checkSocketRate(socket.id, "register-share-code", 15, 60000)) return;
    if (/^\d{6}$/.test(code) && transferId && metadata) {
      const now = Date.now();
      Object.keys(shareCodesMap).forEach((k) => {
        if (now - (shareCodesMap[k].createdAt || 0) > SHARE_CODE_TTL_MS) {
          delete shareCodesMap[k];
        }
      });
      if (Object.keys(shareCodesMap).length >= MAX_SHARE_CODES) return;
      shareCodesMap[code] = {
        senderId: userId || socket.id,
        socketId: socket.id,
        transferId,
        metadata,
        senderName: typeof senderName === "string" ? senderName.slice(0, 50) : "Sender",
        senderAvatar,
        createdAt: now,
      };
      console.log(`P2P Registry: Registered code [${code}] for user [${senderName || userId || socket.id}]`);
    }
  });

  socket.on("resolve-share-code", ({ code, receiverName, receiverAvatar }) => {
    if (!checkSocketRate(socket.id, "resolve-share-code", 10, 60000)) {
      socket.emit("share-code-error", { message: "Too many attempts. Please wait a minute." });
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      socket.emit("share-code-error", { message: "Share code is invalid or has expired." });
      return;
    }

    const entry = shareCodesMap[code];
    if (!entry) {
      socket.emit("share-code-error", { message: "Share code is invalid or has expired." });
      return;
    }

    console.log(`P2P Registry: Resolved code [${code}]. Connecting receiver [${receiverName || userId}] to sender [${entry.senderName || entry.senderId}]`);

    // Notify sender that a receiver matched the code
    io.to(entry.socketId).emit("share-code-matched", {
      receiverId: userId,
      receiverSocketId: socket.id,
      receiverName,
      receiverAvatar,
    });

    // Notify receiver with the file metadata and sender info
    socket.emit("share-code-resolved", {
      senderId: entry.senderId,
      senderSocketId: entry.socketId,
      transferId: entry.transferId,
      metadata: entry.metadata,
      senderName: entry.senderName,
      senderAvatar: entry.senderAvatar,
    });

    // Remove the code since it is successfully matched (single-use for security)
    delete shareCodesMap[code];
  });

  socket.on("disconnect", () => {
    console.log("A user disconnected", socket.id);
    delete socketUserMap[socket.id];
    for (const key of socketRateMap.keys()) {
      if (key.startsWith(`${socket.id}:`)) socketRateMap.delete(key);
    }

    // Closing one tab must not mark the user offline while another tab/session is alive.
    if (userId && userSocketMap[userId] === socket.id) {
      delete userSocketMap[userId];
      const fallbackSocketId = Object.entries(socketUserMap).find(([, id]) => id === userId)?.[0];
      if (fallbackSocketId) userSocketMap[userId] = fallbackSocketId;
    }
    io.emit("getOnlineUsers", Object.keys(userSocketMap));

    // Clean up active share codes associated with this socket
    Object.keys(shareCodesMap).forEach((code) => {
      if (shareCodesMap[code].socketId === socket.id) {
        console.log(`P2P Registry: Cleaned up orphaned code [${code}]`);
        delete shareCodesMap[code];
      }
    });

    // Cleanup audio rooms
    Object.keys(roomsMap).forEach((roomId) => {
      if (roomsMap[roomId].participants[socket.id]) {
        delete roomsMap[roomId].participants[socket.id];
        socket.to(roomId).emit("user-disconnected", { socketId: socket.id });

        if (Object.keys(roomsMap[roomId].participants).length === 0) {
          delete roomsMap[roomId];
        }
      }
    });
    io.emit("active-rooms-list", getActiveRoomsList());
  });
});

export { io, app, server };

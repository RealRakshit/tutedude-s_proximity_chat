import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import cors from "cors";
import mongoose from "mongoose";
import UserSession from "./models/UserSession.js";

const PORT = Number(process.env.PORT) || 3001;
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/virtual-cosmos";
const PROXIMITY_RADIUS = Number(process.env.PROXIMITY_RADIUS) || 120;
const WORLD_W = Number(process.env.WORLD_WIDTH) || 1600;
const WORLD_H = Number(process.env.WORLD_HEIGHT) || 900;

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true, proximityRadius: PROXIMITY_RADIUS });
});

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: true, credentials: true },
});

/** @type {Map<string, { userId: string, x: number, y: number, displayName: string }>} */
const sockets = new Map();

const lastPersistAt = new Map();
const PERSIST_MS = 800;

function pairRoomKey(a, b) {
  return [a, b].sort().join("::");
}

function distance(u, v) {
  return Math.hypot(u.x - v.x, u.y - v.y);
}

function clampWorld(x, y) {
  const margin = 24;
  return {
    x: Math.min(WORLD_W - margin, Math.max(margin, x)),
    y: Math.min(WORLD_H - margin, Math.max(margin, y)),
  };
}

async function upsertSessionOnline(userId, displayName, socketId, x, y) {
  await UserSession.findOneAndUpdate(
    { userId },
    {
      $set: {
        displayName: displayName || userId,
        "position.x": x,
        "position.y": y,
        socketId,
        isOnline: true,
      },
    },
    { upsert: true, new: true }
  );
}

async function setSessionOffline(socketId) {
  await UserSession.updateMany({ socketId }, { $set: { isOnline: false, socketId: null } });
}

async function persistPosition(userId, x, y, connections) {
  const now = Date.now();
  const last = lastPersistAt.get(userId) || 0;
  if (now - last < PERSIST_MS) return;
  lastPersistAt.set(userId, now);
  await UserSession.updateOne(
    { userId },
    {
      $set: {
        "position.x": x,
        "position.y": y,
        activeConnections: connections,
      },
    }
  ).catch(() => {});
}

function broadcastPositions() {
  const list = Array.from(sockets.values()).map((u) => ({
    userId: u.userId,
    x: u.x,
    y: u.y,
    displayName: u.displayName,
  }));
  io.emit("cosmos:positions", list);
}

/**
 * Recompute proximity for socketId's user vs all others; join/leave pair rooms.
 */
function updateProximityForSocket(socket, mySocketId) {
  const me = sockets.get(mySocketId);
  if (!me) return;

  const myConnections = new Set();

  for (const [otherSid, other] of sockets) {
    if (otherSid === mySocketId) continue;
    const d = distance(me, other);
    const room = pairRoomKey(me.userId, other.userId);
    const inRange = d < PROXIMITY_RADIUS;

    if (inRange) {
      myConnections.add(other.userId);
      if (!socket.rooms.has(room)) {
        socket.join(room);
        const otherSocket = io.sockets.sockets.get(otherSid);
        if (otherSocket) otherSocket.join(room);
        io.to(room).emit("chat:proximity", {
          type: "connect",
          room,
          peers: [me.userId, other.userId],
        });
      }
    } else {
      if (socket.rooms.has(room)) {
        const otherSocket = io.sockets.sockets.get(otherSid);
        const evt = {
          type: "disconnect",
          room,
          peers: [me.userId, other.userId],
        };
        socket.emit("chat:proximity", evt);
        otherSocket?.emit("chat:proximity", evt);
        socket.leave(room);
        otherSocket?.leave(room);
      }
    }
  }

  persistPosition(me.userId, me.x, me.y, [...myConnections]);
}

io.on("connection", (socket) => {
  socket.on("cosmos:join", async (payload) => {
    const userId = String(payload?.userId || "").trim() || `guest_${socket.id.slice(0, 8)}`;
    const displayName = String(payload?.displayName || userId).slice(0, 32);
    let x = Number(payload?.x);
    let y = Number(payload?.y);
    if (!Number.isFinite(x)) x = WORLD_W / 2 + (Math.random() - 0.5) * 200;
    if (!Number.isFinite(y)) y = WORLD_H / 2 + (Math.random() - 0.5) * 200;
    const p = clampWorld(x, y);

    sockets.set(socket.id, {
      userId,
      x: p.x,
      y: p.y,
      displayName,
    });

    await upsertSessionOnline(userId, displayName, socket.id, p.x, p.y);
    socket.emit("cosmos:config", {
      worldWidth: WORLD_W,
      worldHeight: WORLD_H,
      proximityRadius: PROXIMITY_RADIUS,
      selfUserId: userId,
    });
    broadcastPositions();
    updateProximityForSocket(socket, socket.id);
    for (const [sid] of sockets) {
      if (sid !== socket.id) {
        const otherSocket = io.sockets.sockets.get(sid);
        if (otherSocket) updateProximityForSocket(otherSocket, sid);
      }
    }
  });

  socket.on("cosmos:move", (payload) => {
    const me = sockets.get(socket.id);
    if (!me) return;
    const nx = Number(payload?.x);
    const ny = Number(payload?.y);
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;
    const p = clampWorld(nx, ny);
    me.x = p.x;
    me.y = p.y;
    broadcastPositions();
    updateProximityForSocket(socket, socket.id);
    for (const [sid] of sockets) {
      if (sid !== socket.id) {
        const otherSocket = io.sockets.sockets.get(sid);
        if (otherSocket) updateProximityForSocket(otherSocket, sid);
      }
    }
  });

  socket.on("chat:message", (payload) => {
    const room = String(payload?.room || "");
    const text = String(payload?.text || "").trim().slice(0, 500);
    if (!room || !text) return;
    const me = sockets.get(socket.id);
    if (!me || !socket.rooms.has(room)) return;
    io.to(room).emit("chat:message", {
      room,
      userId: me.userId,
      displayName: me.displayName,
      text,
      at: Date.now(),
    });
  });

  socket.on("disconnect", async () => {
    const me = sockets.get(socket.id);
    if (me) {
      for (const [otherSid, other] of sockets) {
        if (otherSid === socket.id) continue;
        const room = pairRoomKey(me.userId, other.userId);
        const otherSocket = io.sockets.sockets.get(otherSid);
        if (!otherSocket?.rooms.has(room)) continue;
        const evt = {
          type: "disconnect",
          room,
          peers: [me.userId, other.userId],
        };
        otherSocket.emit("chat:proximity", evt);
        otherSocket.leave(room);
      }
    }
    sockets.delete(socket.id);
    await setSessionOffline(socket.id);
    broadcastPositions();
    for (const [sid] of sockets) {
      const otherSocket = io.sockets.sockets.get(sid);
      if (otherSocket) updateProximityForSocket(otherSocket, sid);
    }
  });
});

mongoose
  .connect(MONGODB_URI)
  .then(() => {
    httpServer.listen(PORT, () => {
      console.log(`Virtual Cosmos API + Socket.IO on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("MongoDB connection failed:", err.message);
    process.exit(1);
  });

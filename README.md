# Virtual Cosmos (MERN)

A 2D shared space built with **MongoDB**, **Express**, **React**, and **Node.js**, plus **Socket.IO** for real-time sync and **PixiJS** for rendering. When two avatars move within a configurable radius, they automatically share a Socket.IO chat room; moving apart tears the room down and the chat UI idles.

## Why this stack

| Piece | Role |
|--------|------|
| **MongoDB + Mongoose** | Persists `userId`, last `position`, `activeConnections`, online flags — matches the assignment’s session/state requirement. |
| **Express** | HTTP health check and a place to grow REST endpoints (auth, profiles). |
| **Socket.IO** | Position broadcasts, proximity join/leave, and scoped chat messages. |
| **React + Vite** | Fast dev UX and a clear component split (canvas vs chat). |
| **PixiJS** | Hardware-accelerated 2D for many moving avatars without fighting the DOM. |
| **Tailwind** | Minimal, consistent UI for the landing form, HUD, and chat panel. |

## Prerequisites

- Node.js 18+
- MongoDB running locally or a connection string (e.g. [MongoDB Atlas](https://www.mongodb.com/cloud/atlas))

## Setup

1. **Database**

   ```bash
   ```

2. **Server**

   ```bash
   cd server
   cp ../.env.example .env   # optional: edit MONGODB_URI
   npm install
   npm run dev
   ```

3. **Client** (new terminal)

   ```bash
   cd client
   npm install
   npm run dev
   ```

4. Open **http://localhost:5173** in two browser windows, enter the cosmos, move close until the proximity rings overlap — the **chat panel** enables automatically.

## Environment

See `.env.example`. Key server variables:

- `MONGODB_URI` — Mongo connection string  
- `PROXIMITY_RADIUS` — Pixel distance threshold in world space (same units as `x` / `y`)  
- `WORLD_WIDTH` / `WORLD_HEIGHT` — Bounds used by the server and canvas  

For production, set `VITE_SOCKET_URL` on the client to your deployed API origin (or serve the built client behind the same host as Socket.IO).

## Core behaviors

1. **Movement** — WASD / arrow keys; client sends throttled `cosmos:move` events.  
2. **Multiplayer** — Server broadcasts `cosmos:positions` to all sockets.  
3. **Proximity** — For each pair with distance strictly less than `PROXIMITY_RADIUS`, both join a deterministic room `userA::userB` (sorted).  
4. **Chat** — `chat:message` is only accepted if the socket is still in that room; leaving range removes both peers from the room and emits `chat:proximity` disconnect.  

## Scripts

| Location | Command | Purpose |
|----------|---------|---------|
| `server/` | `npm run dev` | Express + Socket.IO with `--watch` |
| `server/` | `npm start` | Production-style start |
| `client/` | `npm run dev` | Vite dev (proxies `/socket.io` → `:3001`) |
| `client/` | `npm run build` | Static production build |

## Assignment mapping

- **User movement + PixiJS** — `client/src/components/CosmosCanvas.jsx`  
- **Real-time positions** — `cosmos:join` / `cosmos:move` / `cosmos:positions` in `server/src/index.js`  
- **Proximity + chat** — `updateProximityForSocket`, Socket.IO rooms, `chat:proximity` / `chat:message`  
- **MongoDB session fields** — `server/src/models/UserSession.js`  

---

Inspired by proximity-based social spaces such as [cosmos.video](https://cosmos.video/).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import CosmosCanvas from "./components/CosmosCanvas.jsx";
import ChatPanel from "./components/ChatPanel.jsx";

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || undefined;

export default function App() {
  const [joined, setJoined] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [selfUserId, setSelfUserId] = useState(null);
  const [world, setWorld] = useState({ w: 1600, h: 900, proximityRadius: 120 });
  const [players, setPlayers] = useState([]);
  const [localPosition, setLocalPosition] = useState({ x: 800, y: 450 });
  const [chatRooms, setChatRooms] = useState([]);
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [messagesByRoom, setMessagesByRoom] = useState({});
  const [chatDraft, setChatDraft] = useState("");

  const socketRef = useRef(null);
  const moveThrottleRef = useRef(null);
  const lastSentRef = useRef({ x: null, y: null });

  const connectSocket = useCallback(() => {
    if (socketRef.current?.connected) return socketRef.current;
    const s = io(SOCKET_URL, {
      path: "/socket.io",
      transports: ["websocket", "polling"],
    });
    socketRef.current = s;
    return s;
  }, []);

  useEffect(() => {
    const s = connectSocket();

    const onConfig = (cfg) => {
      setSelfUserId(cfg.selfUserId);
      setWorld({
        w: cfg.worldWidth,
        h: cfg.worldHeight,
        proximityRadius: cfg.proximityRadius,
      });
      setLocalPosition({
        x: cfg.worldWidth / 2,
        y: cfg.worldHeight / 2,
      });
    };

    const onPositions = (list) => {
      setPlayers(Array.isArray(list) ? list : []);
    };

    const onProximity = (evt) => {
      if (evt?.type === "connect" && evt.room) {
        setChatRooms((prev) => {
          if (prev.some((r) => r.room === evt.room)) return prev;
          return [...prev, { room: evt.room, peers: evt.peers || [] }];
        });
        setSelectedRoom((cur) => cur || evt.room);
      }
      if (evt?.type === "disconnect" && evt.room) {
        setChatRooms((prev) => prev.filter((r) => r.room !== evt.room));
        setMessagesByRoom((prev) => {
          const next = { ...prev };
          delete next[evt.room];
          return next;
        });
        setSelectedRoom((cur) => (cur === evt.room ? null : cur));
      }
    };

    const onChatMessage = (msg) => {
      if (!msg?.room) return;
      setMessagesByRoom((prev) => ({
        ...prev,
        [msg.room]: [...(prev[msg.room] || []), msg],
      }));
    };

    s.on("cosmos:config", onConfig);
    s.on("cosmos:positions", onPositions);
    s.on("chat:proximity", onProximity);
    s.on("chat:message", onChatMessage);

    return () => {
      s.off("cosmos:config", onConfig);
      s.off("cosmos:positions", onPositions);
      s.off("chat:proximity", onProximity);
      s.off("chat:message", onChatMessage);
    };
  }, [connectSocket]);

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, []);

  const emitMove = useCallback(
    (pos) => {
      const s = socketRef.current;
      if (!s?.connected || !joined) return;
      const lx = lastSentRef.current.x;
      const ly = lastSentRef.current.y;
      if (lx === pos.x && ly === pos.y) return;
      lastSentRef.current = { x: pos.x, y: pos.y };
      s.emit("cosmos:move", { x: pos.x, y: pos.y });
    },
    [joined]
  );

  const onLocalPosition = useCallback((updater) => {
    setLocalPosition((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (moveThrottleRef.current) clearTimeout(moveThrottleRef.current);
      moveThrottleRef.current = setTimeout(() => emitMove(next), 40);
      return next;
    });
  }, [emitMove]);

  const handleEnter = (e) => {
    e.preventDefault();
    const name = displayName.trim() || `Traveler ${Math.floor(Math.random() * 900 + 100)}`;
    const s = connectSocket();
    const startX = world.w / 2 + (Math.random() - 0.5) * 160;
    const startY = world.h / 2 + (Math.random() - 0.5) * 160;
    const doJoin = () => {
      s.emit("cosmos:join", {
        displayName: name,
        x: startX,
        y: startY,
      });
      setLocalPosition({ x: startX, y: startY });
      lastSentRef.current = { x: startX, y: startY };
      setJoined(true);
    };
    if (s.connected) doJoin();
    else {
      s.once("connect", doJoin);
      s.connect();
    }
  };

  const peerLabel = useCallback(
    (roomInfo) => {
      if (!roomInfo?.peers || !selfUserId) return "Partner";
      const other = roomInfo.peers.find((id) => id !== selfUserId);
      const p = players.find((pl) => pl.userId === other);
      return p?.displayName || other || "Partner";
    },
    [players, selfUserId]
  );

  const sendChat = useCallback(() => {
    const text = chatDraft.trim();
    const s = socketRef.current;
    if (!text || !selectedRoom || !s?.connected) return;
    s.emit("chat:message", { room: selectedRoom, text });
    setChatDraft("");
  }, [chatDraft, selectedRoom]);

  const mergedPlayers = useMemo(() => {
    const map = new Map(players.map((p) => [p.userId, { ...p }]));
    if (selfUserId) {
      const cur = map.get(selfUserId) || {
        userId: selfUserId,
        displayName: displayName,
        x: localPosition.x,
        y: localPosition.y,
      };
      map.set(selfUserId, {
        ...cur,
        x: localPosition.x,
        y: localPosition.y,
        displayName: displayName || cur.displayName,
      });
    }
    return [...map.values()];
  }, [players, selfUserId, localPosition, displayName]);

  useEffect(() => {
    if (chatRooms.length === 0) {
      setSelectedRoom(null);
      return;
    }
    setSelectedRoom((cur) => {
      if (cur && chatRooms.some((r) => r.room === cur)) return cur;
      return chatRooms[0].room;
    });
  }, [chatRooms]);

  const chatActive = chatRooms.length > 0 && selectedRoom;

  if (!joined) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center px-4 py-16">
        <div className="w-full max-w-md rounded-2xl border border-cosmos-line bg-cosmos-panel p-8 shadow-xl shadow-violet-950/30">
          <h1 className="text-2xl font-semibold tracking-tight text-white">Virtual Cosmos</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            A shared 2D space with proximity-based chat. WASD or arrow keys to explore. MERN +
            Socket.IO + PixiJS.
          </p>
          <form className="mt-8 space-y-4" onSubmit={handleEnter}>
            <div>
              <label className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Display name
              </label>
              <input
                className="mt-1 w-full rounded-lg border border-cosmos-line bg-cosmos-void px-3 py-2.5 text-slate-100 outline-none focus:border-violet-500"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="How should others see you?"
                maxLength={32}
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-violet-600 py-3 text-sm font-semibold text-white transition hover:bg-violet-500"
            >
              Enter the cosmos
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col gap-4 p-4 md:flex-row md:p-6">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-white">Virtual Cosmos</h1>
            <p className="text-xs text-slate-500">
              You are <span className="text-violet-300">{displayName}</span>
              {selfUserId ? (
                <span className="text-slate-600"> · id {selfUserId.slice(0, 12)}…</span>
              ) : null}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="rounded-full border border-cosmos-line bg-cosmos-panel px-3 py-1">
              Radius <strong className="text-violet-300">{world.proximityRadius}</strong> px
            </span>
            <span className="rounded-full border border-cosmos-line bg-cosmos-panel px-3 py-1">
              Online <strong className="text-violet-300">{mergedPlayers.length}</strong>
            </span>
          </div>
        </header>

        <div className="min-h-[360px] flex-1">
          <CosmosCanvas
            worldWidth={world.w}
            worldHeight={world.h}
            proximityRadius={world.proximityRadius}
            selfUserId={selfUserId}
            players={mergedPlayers}
            localPosition={localPosition}
            onLocalPosition={onLocalPosition}
          />
        </div>

        <section className="rounded-xl border border-cosmos-line bg-cosmos-panel/60 px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Active connections
          </p>
          {chatRooms.length === 0 ? (
            <p className="mt-1 text-sm text-slate-500">No one in range — keep moving.</p>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-2">
              {chatRooms.map((r) => (
                <li
                  key={r.room}
                  className="rounded-lg border border-violet-500/40 bg-violet-950/30 px-3 py-1.5 text-sm text-violet-100"
                >
                  {peerLabel(r)}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="flex min-h-[420px] w-full shrink-0 md:max-w-sm md:min-h-0">
        <ChatPanel
          active={chatActive}
          selectedRoom={selectedRoom}
          rooms={chatRooms}
          messagesByRoom={messagesByRoom}
          peerLabel={peerLabel}
          onSelectRoom={setSelectedRoom}
          onSend={sendChat}
          draft={chatDraft}
          onDraft={setChatDraft}
        />
      </div>
    </div>
  );
}

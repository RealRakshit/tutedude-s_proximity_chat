export default function ChatPanel({
  active,
  selectedRoom,
  rooms,
  messagesByRoom,
  peerLabel,
  onSelectRoom,
  onSend,
  draft,
  onDraft,
}) {
  if (!active || !selectedRoom) {
    return (
      <aside className="flex w-full max-w-sm flex-col justify-center rounded-xl border border-dashed border-cosmos-line bg-cosmos-panel/40 p-6 text-center text-sm text-slate-500">
        <p className="font-medium text-slate-400">Proximity chat</p>
        <p className="mt-2 leading-relaxed">
          Move closer to another traveler until your zones overlap. A secure chat channel opens
          automatically; it closes when you drift apart.
        </p>
      </aside>
    );
  }

  const msgs = messagesByRoom[selectedRoom] || [];

  return (
    <aside className="flex h-full min-h-0 w-full max-w-sm flex-col rounded-xl border border-cosmos-line bg-cosmos-panel shadow-lg shadow-violet-950/20">
      <header className="border-b border-cosmos-line px-4 py-3">
        <p className="text-xs font-medium uppercase tracking-wider text-violet-300/90">
          Active channel
        </p>
        {rooms.length > 1 ? (
          <select
            className="mt-2 w-full rounded-lg border border-cosmos-line bg-cosmos-void px-3 py-2 text-sm text-slate-100 outline-none focus:border-violet-500"
            value={selectedRoom}
            onChange={(e) => onSelectRoom(e.target.value)}
          >
            {rooms.map((r) => (
              <option key={r.room} value={r.room}>
                {peerLabel(r)}
              </option>
            ))}
          </select>
        ) : (
          <p className="mt-1 truncate text-sm text-slate-200">{peerLabel(rooms[0])}</p>
        )}
      </header>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {msgs.length === 0 ? (
          <p className="text-center text-xs text-slate-500">Say hello — you are in range.</p>
        ) : (
          msgs.map((m) => (
            <div
              key={`${m.at}-${m.userId}-${m.text.slice(0, 12)}`}
              className="rounded-lg bg-cosmos-void/80 px-3 py-2 text-sm"
            >
              <span className="text-xs font-semibold text-violet-300">{m.displayName}</span>
              <p className="mt-0.5 text-slate-200">{m.text}</p>
            </div>
          ))
        )}
      </div>
      <form
        className="border-t border-cosmos-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSend();
        }}
      >
        <div className="flex gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => onDraft(e.target.value)}
            placeholder="Message…"
            className="min-w-0 flex-1 rounded-lg border border-cosmos-line bg-cosmos-void px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 outline-none focus:border-violet-500"
            maxLength={500}
          />
          <button
            type="submit"
            className="shrink-0 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-violet-500"
          >
            Send
          </button>
        </div>
      </form>
    </aside>
  );
}

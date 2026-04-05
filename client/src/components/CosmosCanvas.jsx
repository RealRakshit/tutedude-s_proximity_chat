import { useEffect, useRef, useCallback } from "react";
import { Application, Container, Graphics } from "pixi.js";

function colorForUser(userId) {
  let h = 0;
  for (let i = 0; i < userId.length; i++) {
    h = (h * 31 + userId.charCodeAt(i)) >>> 0;
  }
  const hue = h % 360;
  return hslToPixi(hue, 0.72, 0.55);
}

function isTypingContext(target) {
  if (!target || typeof target.closest !== "function") return false;
  const el = target.closest(
    'input:not([type="button"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="reset"]):not([type="file"]):not([type="hidden"]), textarea, select, [contenteditable="true"]'
  );
  return Boolean(el);
}

function hslToPixi(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const R = Math.round((r + m) * 255);
  const G = Math.round((g + m) * 255);
  const B = Math.round((b + m) * 255);
  return (R << 16) | (G << 8) | B;
}

export default function CosmosCanvas({
  worldWidth,
  worldHeight,
  proximityRadius,
  selfUserId,
  players,
  localPosition,
  onLocalPosition,
}) {
  const hostRef = useRef(null);
  const appRef = useRef(null);
  const worldRef = useRef(null);
  const avatarsRef = useRef(new Map());
  const keysRef = useRef(new Set());
  const rafRef = useRef(0);
  const speed = 4.2;

  const layoutWorld = useCallback(() => {
    const app = appRef.current;
    const world = worldRef.current;
    const host = hostRef.current;
    if (!app || !world || !host) return;
    const { clientWidth, clientHeight } = host;
    if (clientWidth < 8 || clientHeight < 8) return;
    const sx = clientWidth / worldWidth;
    const sy = clientHeight / worldHeight;
    const scale = Math.min(sx, sy);
    world.scale.set(scale);
    world.position.set(
      (clientWidth - worldWidth * scale) / 2,
      (clientHeight - worldHeight * scale) / 2
    );
  }, [worldWidth, worldHeight]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let destroyed = false;
    const app = new Application();

    (async () => {
      await app.init({
        background: 0x070712,
        antialias: true,
        autoDensity: true,
        resolution: typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
        width: host.clientWidth || 800,
        height: host.clientHeight || 520,
      });
      if (destroyed) {
        app.destroy(true);
        return;
      }
      host.appendChild(app.canvas);
      appRef.current = app;

      const world = new Container();
      worldRef.current = world;
      app.stage.addChild(world);

      const grid = new Graphics();
      const step = 80;
      grid.stroke({ width: 1, color: 0x252547, alpha: 0.45 });
      for (let x = 0; x <= worldWidth; x += step) {
        grid.moveTo(x, 0);
        grid.lineTo(x, worldHeight);
      }
      for (let y = 0; y <= worldHeight; y += step) {
        grid.moveTo(0, y);
        grid.lineTo(worldWidth, y);
      }
      world.addChild(grid);

      const border = new Graphics();
      border.rect(0, 0, worldWidth, worldHeight);
      border.stroke({ width: 2, color: 0x4c1d95, alpha: 0.65 });
      world.addChild(border);

      layoutWorld();
    })();

    const ro = new ResizeObserver(() => {
      const a = appRef.current;
      if (!a || !host) return;
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (w > 0 && h > 0) {
        a.renderer.resize(w, h);
        layoutWorld();
      }
    });
    ro.observe(host);

    return () => {
      destroyed = true;
      ro.disconnect();
      avatarsRef.current.clear();
      if (appRef.current) {
        appRef.current.destroy(true, { children: true });
        appRef.current = null;
      }
      worldRef.current = null;
    };
  }, [worldWidth, worldHeight, layoutWorld]);

  useEffect(() => {
    const moveKeys = new Set([
      "w",
      "a",
      "s",
      "d",
      "arrowup",
      "arrowdown",
      "arrowleft",
      "arrowright",
    ]);

    const onDown = (e) => {
      const k = e.key.toLowerCase();
      if (!moveKeys.has(k)) return;
      if (isTypingContext(e.target)) return;
      keysRef.current.add(k);
      e.preventDefault();
    };
    const onUp = (e) => {
      const k = e.key.toLowerCase();
      if (moveKeys.has(k)) keysRef.current.delete(k);
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, []);

  useEffect(() => {
    if (!onLocalPosition || !selfUserId) return;

    const loop = () => {
      const keys = keysRef.current;
      let dx = 0;
      let dy = 0;
      if (keys.has("w") || keys.has("arrowup")) dy -= 1;
      if (keys.has("s") || keys.has("arrowdown")) dy += 1;
      if (keys.has("a") || keys.has("arrowleft")) dx -= 1;
      if (keys.has("d") || keys.has("arrowright")) dx += 1;
      if (dx !== 0 || dy !== 0) {
        const len = Math.hypot(dx, dy) || 1;
        onLocalPosition((prev) => {
          const nx = prev.x + (dx / len) * speed;
          const ny = prev.y + (dy / len) * speed;
          const margin = 22;
          return {
            x: Math.min(worldWidth - margin, Math.max(margin, nx)),
            y: Math.min(worldHeight - margin, Math.max(margin, ny)),
          };
        });
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [onLocalPosition, selfUserId, worldWidth, worldHeight]);

  useEffect(() => {
    const world = worldRef.current;
    if (!world) return;

    const avatars = avatarsRef.current;
    const seen = new Set();

    const radiusZone = (g, cx, cy, r, isSelf) => {
      g.clear();
      g.circle(cx, cy, r);
      g.stroke({ width: isSelf ? 2 : 1, color: isSelf ? 0xa78bfa : 0x6366f1, alpha: 0.35 });
    };

    const drawBody = (g, cx, cy, bodyR, fillColor, isSelf) => {
      g.circle(cx, cy, bodyR);
      g.fill({ color: fillColor, alpha: isSelf ? 1 : 0.92 });
      if (isSelf) {
        g.circle(cx, cy, bodyR + 1);
        g.stroke({ width: 2, color: 0xffffff, alpha: 0.35 });
      }
    };

    for (const p of players) {
      seen.add(p.userId);
      let entry = avatars.get(p.userId);
      if (!entry) {
        const zone = new Graphics();
        const body = new Graphics();
        world.addChild(zone);
        world.addChild(body);
        entry = { zone, body };
        avatars.set(p.userId, entry);
      }
      const isSelf = p.userId === selfUserId;
      const x = isSelf ? localPosition.x : p.x;
      const y = isSelf ? localPosition.y : p.y;
      const bodyR = 18;
      const fill = colorForUser(p.userId);
      radiusZone(entry.zone, x, y, proximityRadius, isSelf);
      entry.body.clear();
      drawBody(entry.body, x, y, bodyR, fill, isSelf);
    }

    for (const id of avatars.keys()) {
      if (!seen.has(id)) {
        const entry = avatars.get(id);
        entry.zone.destroy();
        entry.body.destroy();
        avatars.delete(id);
      }
    }
  }, [players, selfUserId, localPosition, proximityRadius]);

  return (
    <div
      ref={hostRef}
      className="relative h-full min-h-[320px] w-full overflow-hidden rounded-xl border border-cosmos-line bg-[#05050c]"
      tabIndex={0}
    />
  );
}

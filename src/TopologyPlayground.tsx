import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronRight, Minus, Play, Plus, Power, Send, X } from "lucide-react";

/* Topology Playground (ICT অধ্যায় 2): Bus / Star / Ring / Tree / Mesh
   simulator — add/remove nodes, animated packet along its path,
   node failure shows what breaks. */

const bn = (v: number) => String(v); // English digits (user, 2026-12-22)
type Topo = "bus" | "star" | "ring" | "tree" | "mesh";
const TOPOS: { id: Topo; name: string }[] = [
  { id: "bus", name: "Bus" },
  { id: "star", name: "Star" },
  { id: "ring", name: "Ring" },
  { id: "tree", name: "Tree" },
  { id: "mesh", name: "Mesh" },
];

const W = 360, H = 280, CX = W / 2, CY = 132;

function positions(topo: Topo, n: number): { x: number; y: number }[] {
  if (topo === "bus") {
    return Array.from({ length: n }, (_, i) => ({
      x: 44 + (i * (W - 88)) / Math.max(1, n - 1), y: i % 2 ? 196 : 68,
    }));
  }
  if (topo === "tree") {
    // root 0, its children, then leaves; with no leaves (n<=4) spread
    // the two rows out so the canvas doesn't sit half-empty.
    const leafRows = n > 4;
    const pts = [{ x: CX, y: leafRows ? 44 : 74 }];
    const mid = Math.min(3, n - 1);
    for (let i = 0; i < mid; i++) pts.push({ x: CX + (i - (mid - 1) / 2) * 118, y: leafRows ? 132 : 196 });
    const leaves = n - 1 - mid;
    for (let i = 0; i < leaves; i++) {
      const parent = pts[1 + (i % mid)] ?? pts[0]!;
      const sib = Math.floor(i / mid);
      pts.push({ x: parent.x + (sib - 0.5) * 52, y: 226 });
    }
    return pts;
  }
  // star / ring / mesh: nodes on a circle (star node 0 is the switch)
  const start = topo === "star" ? 1 : 0;
  const count = topo === "star" ? n - 1 : n;
  const pts: { x: number; y: number }[] = topo === "star" ? [{ x: CX, y: CY }] : [];
  for (let i = 0; i < count; i++) {
    const a = (i / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
    pts.push({ x: CX + Math.cos(a) * 128, y: CY + Math.sin(a) * 96 });
  }
  void start;
  return pts;
}

function edges(topo: Topo, n: number): [number, number][] {
  const e: [number, number][] = [];
  if (topo === "bus") { /* drops to backbone, drawn separately */ }
  else if (topo === "star") for (let i = 1; i < n; i++) e.push([0, i]);
  else if (topo === "ring") for (let i = 0; i < n; i++) e.push([i, (i + 1) % n]);
  else if (topo === "mesh") for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) e.push([i, j]);
  else if (topo === "tree") {
    const mid = Math.min(3, n - 1);
    for (let i = 1; i <= mid; i++) e.push([0, i]);
    for (let i = mid + 1; i < n; i++) e.push([1 + ((i - mid - 1) % mid), i]);
  }
  return e;
}

/* Shortest path over live nodes (bus travels along the backbone). */
function findPath(topo: Topo, n: number, from: number, to: number, dead: Set<number>): number[] | null {
  if (dead.has(from) || dead.has(to)) return null;
  if (topo === "bus") return [from, to]; // backbone carries it; a dead node doesn't cut the bus
  const adj = new Map<number, number[]>();
  for (const [a, b] of edges(topo, n)) {
    if (dead.has(a) || dead.has(b)) continue;
    adj.set(a, [...(adj.get(a) ?? []), b]);
    adj.set(b, [...(adj.get(b) ?? []), a]);
  }
  const prev = new Map<number, number>([[from, -1]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur === to) break;
    for (const nx of adj.get(cur) ?? []) {
      if (!prev.has(nx)) { prev.set(nx, cur); queue.push(nx); }
    }
  }
  if (!prev.has(to)) return null;
  const path: number[] = [];
  let cur = to;
  while (cur !== -1) { path.unshift(cur); cur = prev.get(cur) ?? -1; }
  return path;
}

export default function TopologyPlayground() {
  const [topo, setTopo] = useState<Topo>("bus");
  const [n, setN] = useState(6);
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(3);
  const [dead, setDead] = useState<Set<number>>(new Set());
  const [packet, setPacket] = useState<{ x: number; y: number } | null>(null);
  type Status = { kind: "ok" | "fail" | "info"; title: string; path: (number | string)[] | null };
  const [status, setStatus] = useState<Status | null>(null);
  const rafRef = useRef<number>(0);

  const pts = useMemo(() => positions(topo, n), [topo, n]);
  const eds = useMemo(() => edges(topo, n), [topo, n]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const reset = (t: Topo, count: number) => {
    cancelAnimationFrame(rafRef.current);
    setPacket(null); setStatus(null); setDead(new Set());
    setFrom(t === "star" ? 1 : 0);
    setTo(Math.min(count - 1, t === "star" ? 3 : 3));
    lastTapRef.current = null;
  };

  /* 1 ক্লিক = পাঠাবে (সবুজ), ডাবল ক্লিক = পাবে (হলুদ)।
     Single tap applies at once; a second tap on the same node within
     600ms turns it into the receiver and restores the sender from
     before the first tap (or swaps if it already was the sender). */
  const lastTapRef = useRef<{ i: number; at: number; prevFrom: number; prevTo: number } | null>(null);
  const tapNode = (i: number) => {
    const now = performance.now();
    const last = lastTapRef.current;
    if (last && last.i === i && now - last.at < 600) {
      if (last.prevFrom === i) { setFrom(last.prevTo); setTo(i); }
      else { setFrom(last.prevFrom); setTo(i); }
      lastTapRef.current = null;
    } else {
      lastTapRef.current = { i, at: now, prevFrom: from, prevTo: to };
      if (i === to) { setFrom(i); setTo(from); }
      else setFrom(i);
    }
    setStatus(null);
  };

  const toggleDead = (i: number) => {
    setDead((d) => {
      const next = new Set(d);
      if (next.has(i)) next.delete(i); else next.add(i);
      return next;
    });
    setStatus(null);
  };

  const send = () => {
    cancelAnimationFrame(rafRef.current);
    if (from === to) { setStatus({ kind: "fail", title: "দুটি আলাদা নোড বাছো", path: null }); return; }
    const path = findPath(topo, n, from, to, dead);
    if (!path) {
      setPacket(null);
      setStatus({ kind: "fail", path: [from + 1, to + 1],
        title: dead.has(from) || dead.has(to) ? "নোড বন্ধ — প্যাকেট যাবে না" : "পথ বন্ধ — পৌঁছাবে না" });
      return;
    }
    // Waypoints: bus goes drop -> backbone -> drop.
    const way: { x: number; y: number }[] = [];
    if (topo === "bus") {
      const a = pts[from]!, b = pts[to]!;
      way.push(a, { x: a.x, y: CY }, { x: b.x, y: CY }, b);
    } else {
      for (const i of path) way.push(pts[i]!);
    }
    const chips: (number | string)[] = topo === "bus"
      ? [from + 1, "backbone", to + 1]
      : path.map((i) => (topo === "star" && i === 0 ? "Switch" : i + 1));
    setStatus({ kind: "info", title: "প্যাকেট যাচ্ছে", path: chips });
    const segs = way.slice(1).map((p, i) => Math.hypot(p.x - way[i]!.x, p.y - way[i]!.y));
    const total = segs.reduce((a, b) => a + b, 0) || 1;
    const t0 = performance.now();
    const dur = Math.max(700, total * 3.2);
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      let dist = k * total;
      let i = 0;
      while (i < segs.length - 1 && dist > (segs[i] ?? 0)) { dist -= segs[i] ?? 0; i++; }
      const a = way[i]!, b = way[i + 1] ?? a;
      const f = (segs[i] ?? 1) === 0 ? 0 : dist / (segs[i] ?? 1);
      setPacket({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
      if (k < 1) rafRef.current = requestAnimationFrame(tick);
      else { setStatus({ kind: "ok", title: "পৌঁছেছে", path: chips }); }
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="টপোলজি বাছো">
        {TOPOS.map((t) => (
          <button key={t.id} type="button" aria-pressed={topo === t.id}
            onClick={() => { setTopo(t.id); reset(t.id, n); }}
            className={`h-9 truncate rounded-xl px-0.5 text-sm font-bold ${topo === t.id
              ? "bg-gradient-to-r from-[#245beb] to-[#5b8cff] text-white"
              : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
            {t.name}
          </button>
        ))}
      </div>

      <div className="card overflow-hidden p-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full [touch-action:manipulation]" role="img"
          aria-label={`${topo} টপোলজি, ${bn(n)}টি নোড`}>
          {topo === "bus" && (
            <>
              <line x1={24} y1={CY} x2={W - 24} y2={CY} stroke="#5b8cff" strokeWidth={5} strokeLinecap="round" />
              {pts.map((p, i) => (
                <line key={i} x1={p.x} y1={p.y} x2={p.x} y2={CY}
                  stroke={dead.has(i) ? "#f43f8e" : "#3b4470"} strokeWidth={2} strokeDasharray={dead.has(i) ? "4 4" : undefined} />
              ))}
            </>
          )}
          {eds.map(([a, b], i) => (
            <line key={i} x1={pts[a]!.x} y1={pts[a]!.y} x2={pts[b]!.x} y2={pts[b]!.y}
              stroke={dead.has(a) || dead.has(b) ? "#f43f8e" : "#3b4470"}
              strokeWidth={topo === "mesh" ? 1.2 : 2}
              strokeDasharray={dead.has(a) || dead.has(b) ? "4 4" : undefined} />
          ))}
          {pts.map((p, i) => {
            const isDead = dead.has(i);
            const isFrom = i === from, isTo = i === to;
            return (
              <g key={i} onClick={() => tapNode(i)} style={{ cursor: "pointer" }}
                role="button" aria-label={`নোড ${i + 1}${topo === "star" && i === 0 ? " Switch" : ""}${isFrom ? " পাঠাবে" : isTo ? " পাবে" : ""}${isDead ? " বন্ধ" : ""}`}>
                <circle cx={p.x} cy={p.y} r={21} fill="transparent" />
                <circle cx={p.x} cy={p.y} r={16}
                  fill={isDead ? "#3a1028" : isFrom ? "#0ea371" : isTo ? "#ffb020" : "#141d38"}
                  stroke={isDead ? "#f43f8e" : isFrom ? "#0ea371" : isTo ? "#ffb020" : "#5b8cff"}
                  strokeWidth={2.5} />
                <text x={p.x} y={p.y + 4.5} textAnchor="middle" fontSize={topo === "star" && i === 0 ? 9 : 12}
                  fontWeight={700} fill={isDead ? "#fb6fa5" : isFrom || isTo ? "#081026" : "#f8faff"}>
                  {isDead ? "✗" : topo === "star" && i === 0 ? "SW" : i + 1}
                </text>
                {(isFrom || isTo) && (
                  <>
                    <rect x={p.x - (isFrom ? 19 : 15)} y={p.y + 19} width={isFrom ? 38 : 30} height={14} rx={7}
                      fill={isFrom ? "#0ea371" : "#ffb020"} />
                    <text x={p.x} y={p.y + 29.5} textAnchor="middle" fontSize={9} fontWeight={700} fill="#081026">
                      {isFrom ? "পাঠাবে" : "পাবে"}
                    </text>
                  </>
                )}
              </g>
            );
          })}
          {packet && (
            <g aria-hidden>
              <circle cx={packet.x} cy={packet.y} r={10} fill="#4da3ff" opacity={0.3} />
              <circle cx={packet.x} cy={packet.y} r={5.5} fill="#4da3ff" stroke="#fff" strokeWidth={1.5} />
            </g>
          )}
        </svg>
        <p className="px-2 pb-1 text-center text-[13px] font-semibold text-[var(--dim)]">
          <span className="text-[#0ea371]">1 ক্লিক = পাঠাবে</span> ·{" "}
          <span className="text-[#ffb020]">ডাবল ক্লিক = পাবে</span>
        </p>
      </div>

      <div className="flex items-center gap-2">
        <button type="button" onClick={send}
          className="flex min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl bg-gradient-to-r from-[#245beb] to-[#4da3ff] py-3 font-bold text-white">
          <Play size={17} aria-hidden /> প্যাকেট পাঠাও
        </button>
        <div className="card flex shrink-0 items-center gap-1 rounded-2xl px-1.5 py-1.5" role="group" aria-label="নোড সংখ্যা">
          <button type="button" aria-label="নোড কমাও" disabled={n <= 4}
            onClick={() => { const c = Math.max(4, n - 1); setN(c); reset(topo, c); }}
            className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--surface2)] disabled:opacity-40"><Minus size={16} aria-hidden /></button>
          <span className="min-w-14 text-center text-sm font-bold">{bn(n)}টি নোড</span>
          <button type="button" aria-label="নোড বাড়াও" disabled={n >= 9}
            onClick={() => { const c = Math.min(9, n + 1); setN(c); reset(topo, c); }}
            className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--surface2)] disabled:opacity-40"><Plus size={16} aria-hidden /></button>
        </div>
      </div>

      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${pts.length}, minmax(0, 1fr))` }} role="group" aria-label="নোড বন্ধ বা চালু করো">
        {pts.map((_, i) => (
          <button key={i} type="button" onClick={() => toggleDead(i)} aria-pressed={dead.has(i)}
            aria-label={`নোড ${i + 1} ${dead.has(i) ? "চালু করো" : "বন্ধ করো"}`}
            className={`flex h-9 items-center justify-center gap-1 truncate rounded-xl px-0.5 text-[13px] font-bold ${dead.has(i)
              ? "bg-[#f43f8e]/20 text-[#fb6fa5]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
            <Power size={13} aria-hidden /> {topo === "star" && i === 0 ? "Switch" : i + 1}
          </button>
        ))}
      </div>

      {status && (
        <div role="status" className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 ${
          status.kind === "ok" ? "border-[#0ea371]/40 bg-[#0ea371]/10"
          : status.kind === "fail" ? "border-[#f43f8e]/40 bg-[#f43f8e]/10"
          : "border-[#4da3ff]/40 bg-[#4da3ff]/10"}`}>
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#0b1020] ${
            status.kind === "ok" ? "bg-[#0ea371]" : status.kind === "fail" ? "bg-[#f43f8e]" : "bg-[#4da3ff]"}`}>
            {status.kind === "ok" ? <Check size={19} strokeWidth={3} />
              : status.kind === "fail" ? <X size={19} strokeWidth={3} />
              : <Send size={17} strokeWidth={2.6} />}
          </span>
          <span className="min-w-0">
            <span className="block font-bold leading-tight">{status.title}</span>
            {status.path && (
              <span className="mt-1.5 flex flex-wrap items-center gap-1">
                {status.path.map((c, i) => (
                  <span key={i} className="flex items-center gap-1">
                    {i > 0 && <ChevronRight size={14} className="text-[var(--dim)]" />}
                    <span className={`rounded-full px-2 py-0.5 text-[13px] font-bold leading-5 ${
                      i === 0 ? "bg-[#0ea371]/20 text-[#0ea371]"
                      : i === status.path!.length - 1 ? "bg-[#ffb020]/20 text-[#ffb020]"
                      : "bg-[var(--surface2)] text-[var(--text)]"}`}>{typeof c === "number" ? bn(c) : c}</span>
                  </span>
                ))}
              </span>
            )}
          </span>
        </div>
      )}
    </div>
  );
}

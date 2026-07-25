"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Radar, GitGraph, Split, RefreshCw, Layers, MousePointerClick, X, Flag,
  Check, ArrowUpDown, Cpu, UserCheck,
} from "lucide-react";
import { CLAIMS, REASON_COLORS, DEPT_COLORS, STATUS_COLORS, type Status, type Claim } from "@/lib/claims";

const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");

const CAPABILITIES = [
  { icon: Radar, title: "Continuous ingestion", body: "A watchdog daemon validates each new CSV, de-dupes on claim_id, and rebuilds the vector + graph indexes.", tint: "#2dd4bf" },
  { icon: GitGraph, title: "GraphRAG", body: "A NetworkX graph links payers, departments, statuses, and denial reasons for multi-hop reasoning.", tint: "#a78bfa" },
  { icon: Split, title: "Agentic routing", body: "A heuristic (optionally LLM) router sends each question to the vector or graph engine.", tint: "#22d3ee" },
  { icon: RefreshCw, title: "Self-reflective retrieval", body: "On low confidence it rewrites the query with extracted constraints and retries via the graph.", tint: "#fbbf24" },
  { icon: Layers, title: "Async batch", body: "An asyncio runner answers large question sets concurrently with latency metadata.", tint: "#34d399" },
];

const PAYER_COLORS: Record<string, string> = {
  Aetna: "#22d3ee", Cigna: "#a78bfa", Humana: "#34d399", "Blue Cross": "#38bdf8",
  Medicaid: "#fbbf24", Medicare: "#f472b6", United: "#2dd4bf",
};

type DimKey = "reason" | "dept" | "payer" | "status";
const DIMS: { key: DimKey; label: string; pick: (c: Claim) => string; colors: Record<string, string> }[] = [
  { key: "reason", label: "Reason", pick: (c) => c.reason, colors: REASON_COLORS },
  { key: "dept", label: "Department", pick: (c) => c.dept, colors: DEPT_COLORS },
  { key: "payer", label: "Payer", pick: (c) => c.payer, colors: PAYER_COLORS },
  { key: "status", label: "Status", pick: (c) => c.status, colors: STATUS_COLORS as Record<string, string> },
];
const pickBy = (c: Claim, k: DimKey) => DIMS.find((d) => d.key === k)!.pick(c);

const STATUS_TABS: (Status | "All")[] = ["All", "Denied", "Appealed", "Pending", "Paid"];
type SortKey = "amount" | "date" | "id";

function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="panel-tight p-3.5">
      <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-1 truncate text-xl font-semibold text-slate-100">{value}</div>
      {sub && <div className="mt-0.5 truncate text-[11px] text-slate-400">{sub}</div>}
    </div>
  );
}

function AnalyticsExplorer() {
  const [dimKey, setDimKey] = useState<DimKey>("reason");
  const [active, setActive] = useState<Partial<Record<DimKey, string>>>({});
  const [sortKey, setSortKey] = useState<SortKey>("amount");
  const [sortDir, setSortDir] = useState<1 | -1>(-1);
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  const [resolved, setResolved] = useState<Set<string>>(new Set());
  const [scanning, setScanning] = useState(false);
  const firstRun = useRef(true);

  // live simulation: a claim is "processed" every ~1.8s, pulsing its bar
  const [live, setLive] = useState<Claim | null>(null);
  const [processed, setProcessed] = useState(0);

  const dim = DIMS.find((d) => d.key === dimKey)!;

  const rows = useMemo(
    () => CLAIMS.filter((c) => (Object.keys(active) as DimKey[]).every((k) => pickBy(c, k) === active[k])),
    [active],
  );
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  useEffect(() => {
    const tick = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const pool = rowsRef.current.length ? rowsRef.current : CLAIMS;
      setLive(pool[Math.floor(Math.random() * pool.length)]);
      setProcessed((p) => p + 1);
    };
    tick();
    const id = setInterval(tick, 1800);
    return () => clearInterval(id);
  }, []);

  const buckets = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of rows) m.set(dim.pick(c), (m.get(dim.pick(c)) ?? 0) + 1);
    const total = rows.length || 1;
    return Array.from(m.entries())
      .map(([label, count]) => ({ label, count, pct: Math.round((count / total) * 100), color: dim.colors[label] ?? "#94a3b8" }))
      .sort((a, b) => b.count - a.count);
  }, [rows, dim]);

  const max = buckets[0]?.count ?? 1;
  const billed = rows.reduce((s, c) => s + c.amount, 0);
  const liveLabel = live ? dim.pick(live) : null;

  const filterSig = JSON.stringify(active) + dimKey;
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    setScanning(true);
    const t = setTimeout(() => setScanning(false), 650);
    return () => clearTimeout(t);
  }, [filterSig]);

  const toggleFilter = (k: DimKey, v: string) =>
    setActive((a) => (a[k] === v ? (() => { const n = { ...a }; delete n[k]; return n; })() : { ...a, [k]: v }));

  const tableRows = useMemo(() => {
    const arr = [...rows];
    arr.sort((a, b) => {
      const x = sortKey === "amount" ? a.amount - b.amount : sortKey === "date" ? a.date.localeCompare(b.date) : a.id.localeCompare(b.id);
      return x * sortDir;
    });
    return arr.slice(0, 9);
  }, [rows, sortKey, sortDir]);

  const setSort = (k: SortKey) => { if (k === sortKey) setSortDir((d) => (d === 1 ? -1 : 1)); else { setSortKey(k); setSortDir(-1); } };
  const toggleFlag = (id: string) => setFlagged((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const queue = Array.from(flagged).filter((id) => !resolved.has(id));

  return (
    <div className="panel p-5">
      {/* controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-white/10 bg-ink-800/60 p-0.5">
          {DIMS.map((d) => (
            <button key={d.key} onClick={() => setDimKey(d.key)}
              className={`rounded-md px-2.5 py-1.5 font-mono text-[11px] transition ${dimKey === d.key ? "bg-brand text-ink-900" : "text-slate-400 hover:text-slate-100"}`}>
              {d.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 font-mono text-[10px] uppercase text-slate-500">status</span>
          {STATUS_TABS.map((s) => {
            const on = s === "All" ? !active.status : active.status === s;
            const c = s === "All" ? "#94a3b8" : STATUS_COLORS[s as Status];
            return (
              <button key={s} onClick={() => (s === "All" ? setActive((a) => { const n = { ...a }; delete n.status; return n; }) : toggleFilter("status", s))}
                className="rounded-md px-2 py-1 font-mono text-[11px] transition"
                style={on ? { background: `${c}22`, color: c, boxShadow: `inset 0 0 0 1px ${c}66` } : { color: "#64748b" }}>
                {s}
              </button>
            );
          })}
        </div>
      </div>

      {/* active cross-filters */}
      <div className="mt-3 flex min-h-[24px] flex-wrap items-center gap-2">
        <span className="font-mono text-[10px] uppercase text-slate-500">filters</span>
        {Object.keys(active).length === 0 && <span className="font-mono text-[11px] text-slate-600">none, click a bar to add</span>}
        {(Object.keys(active) as DimKey[]).map((k) => (
          <button key={k} onClick={() => toggleFilter(k, active[k]!)}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.04] px-2 py-0.5 font-mono text-[10.5px] text-slate-200 hover:border-denied/50">
            {k}={active[k]} <X size={10} />
          </button>
        ))}
      </div>

      {/* live processing line (always running) */}
      <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
        <span className="flex items-center gap-1.5 text-paid">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-paid opacity-70" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-paid" />
          </span>
          live
        </span>
        <AnimatePresence mode="wait">
          {live && (
            <motion.span key={processed} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
              className="text-slate-500">
              <Cpu size={11} className="mr-1 inline text-slate-500" />
              processing <span className="text-slate-200">{live.id}</span> · {live.payer}/{live.dept}
              <span className="text-slate-600"> → </span>
              <span style={{ color: dim.colors[liveLabel!] ?? "#94a3b8" }}>{liveLabel}</span>
            </motion.span>
          )}
        </AnimatePresence>
        <span className="ml-auto text-slate-500" style={{ color: scanning ? "#fbbf24" : undefined }}>
          {scanning ? "scanning 300 rows…" : `processed ${processed} · matched ${rows.length}/300`}
        </span>
      </div>
      <div className="mt-1 h-0.5 w-full overflow-hidden rounded-full bg-white/5">
        <AnimatePresence>
          {scanning && (
            <motion.div key={filterSig} className="h-full bg-gradient-to-r from-brand via-vector to-graph"
              initial={{ width: "0%" }} animate={{ width: "100%" }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: "easeInOut" }} />
          )}
        </AnimatePresence>
      </div>

      {/* live stat tiles */}
      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <StatTile label="Claims in view" value={String(rows.length)} sub={`${Math.round((rows.length / 300) * 100)}% of dataset`} />
        <StatTile label={`Distinct ${dim.label.toLowerCase()}`} value={String(buckets.length)} sub="graph nodes" />
        <StatTile label="Billed in view" value={money(billed)} sub={`avg ${money(billed / (rows.length || 1))}`} />
        <StatTile label={`Top ${dim.label.toLowerCase()}`} value={buckets[0]?.label ?? "n/a"} sub={buckets[0] ? `${buckets[0].count} · ${buckets[0].pct}%` : ""} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        {/* interactive bars with live pulse */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">{dim.label} distribution</p>
            <span className="flex items-center gap-1 font-mono text-[10px] text-slate-500"><MousePointerClick size={11} /> click to filter</span>
          </div>
          <div className="space-y-1.5">
            {buckets.map((b) => {
              const on = active[dimKey] === b.label;
              const isLive = liveLabel === b.label;
              const dimmed = active[dimKey] && !on;
              return (
                <button key={dim.key + b.label} onClick={() => toggleFilter(dimKey, b.label)}
                  className="grid w-full grid-cols-[120px_1fr_auto] items-center gap-3 rounded-md px-1.5 py-1 text-left transition"
                  style={{ background: on ? "rgba(255,255,255,0.05)" : isLive ? "rgba(255,255,255,0.03)" : "transparent", opacity: dimmed ? 0.4 : 1 }}>
                  <span className="truncate font-mono text-[11px]" style={{ color: isLive ? b.color : "#cbd5e1" }}>{b.label}</span>
                  <span className="flex h-2.5 overflow-hidden rounded-full bg-white/5">
                    <motion.span className="h-full rounded-full transition-shadow duration-300"
                      style={{ background: b.color, boxShadow: isLive ? `0 0 12px ${b.color}` : on ? `0 0 8px ${b.color}` : "none" }}
                      initial={false} animate={{ width: `${(b.count / max) * 100}%` }} transition={{ duration: 0.5, ease: "easeOut" }} />
                  </span>
                  <span className="w-16 text-right font-mono text-[11px] text-slate-400">{b.count} <span className="text-slate-600">· {b.pct}%</span></span>
                </button>
              );
            })}
          </div>
        </div>

        {/* live claims table + flag for review */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">matching claims</p>
            <div className="flex items-center gap-2 font-mono text-[10px] text-slate-500">
              {(["amount", "date", "id"] as SortKey[]).map((k) => (
                <button key={k} onClick={() => setSort(k)} className={`inline-flex items-center gap-0.5 ${sortKey === k ? "text-brand-light" : "hover:text-slate-300"}`}>
                  {k}<ArrowUpDown size={9} />
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-hidden rounded-lg border border-white/8">
            {tableRows.map((c) => {
              const fl = flagged.has(c.id);
              const isLive = live?.id === c.id;
              return (
                <div key={c.id} className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-2 border-b border-white/5 px-2.5 py-1.5 last:border-0 font-mono text-[11px] transition-colors"
                  style={{ background: isLive ? "rgba(45,212,191,0.07)" : "transparent" }}>
                  <span className="text-slate-500">{c.id}</span>
                  <span className="truncate text-slate-300">{c.payer}·{c.dept}</span>
                  <span style={{ color: STATUS_COLORS[c.status] }}>{money(c.amount)}</span>
                  <button onClick={() => toggleFlag(c.id)} title="flag for human review"
                    className={`grid h-5 w-5 place-items-center rounded transition ${fl ? "text-pending" : "text-slate-600 hover:text-slate-300"}`}>
                    <Flag size={12} fill={fl ? "#fbbf24" : "none"} />
                  </button>
                </div>
              );
            })}
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-slate-600">showing {tableRows.length} of {rows.length}, ⚑ flags a claim for review</p>
        </div>
      </div>

      {/* human-in-the-loop review queue */}
      <AnimatePresence>
        {(queue.length > 0 || resolved.size > 0) && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}
            className="mt-4 overflow-hidden rounded-xl border border-pending/25 bg-pending/[0.04] p-3.5">
            <div className="mb-2 flex items-center gap-2">
              <UserCheck size={14} className="text-pending" />
              <span className="font-mono text-[12px] text-slate-100">Human-in-the-loop review queue</span>
              <span className="font-mono text-[10px] text-slate-500">{queue.length} pending · {resolved.size} approved</span>
            </div>
            {queue.length === 0 ? (
              <p className="font-mono text-[11px] text-paid">All flagged claims reviewed and approved ✓</p>
            ) : (
              <div className="space-y-1.5">
                {queue.slice(0, 4).map((id) => {
                  const c = CLAIMS.find((x) => x.id === id)!;
                  return (
                    <div key={id} className="flex items-center gap-2 rounded-lg border border-white/8 bg-white/[0.02] px-2.5 py-1.5 font-mono text-[11px]">
                      <span className="text-slate-500">{c.id}</span>
                      <span className="flex-1 truncate text-slate-300">{c.payer}·{c.dept} · &ldquo;{c.reason}&rdquo; · {money(c.amount)}</span>
                      <button onClick={() => setResolved((s) => new Set(s).add(id))}
                        className="inline-flex items-center gap-1 rounded border border-paid/40 bg-paid/10 px-2 py-0.5 text-paid hover:bg-paid/20">
                        <Check size={11} /> approve
                      </button>
                      <button onClick={() => setFlagged((s) => { const n = new Set(s); n.delete(id); return n; })}
                        className="inline-flex items-center gap-1 rounded border border-denied/40 bg-denied/10 px-2 py-0.5 text-denied hover:bg-denied/20">
                        <X size={11} /> dismiss
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Overview() {
  return (
    <section id="overview" className="container-x py-16 sm:py-20">
      <div className="max-w-2xl">
        <div className="eyebrow mb-3">the system</div>
        <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">A miniature data platform for denial analytics</h2>
        <p className="mt-4 text-slate-300">
          Not a single-row lookup tool. The engine is always running: claims stream through and pulse the bars in
          real time. Cross-filter the live dataset by reason, department, payer, and status, watch it re-process,
          inspect the matching claims, and flag any for human review. It&apos;s the same grounded aggregation the
          pipeline runs to answer questions.
        </p>
      </div>

      <div className="mt-9"><AnalyticsExplorer /></div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {CAPABILITIES.map((c, i) => (
          <motion.div key={c.title} initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.4, delay: i * 0.05 }} className="panel p-4">
            <div className="mb-2.5 grid h-8 w-8 place-items-center rounded-lg" style={{ background: `${c.tint}1f`, boxShadow: `inset 0 0 0 1px ${c.tint}55` }}>
              <c.icon size={16} style={{ color: c.tint }} />
            </div>
            <h3 className="text-sm font-semibold text-slate-100">{c.title}</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-slate-400">{c.body}</p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Play, Pause, RotateCcw, FileSpreadsheet, Eye, ShieldCheck, Copy, Split,
  ScanSearch, RefreshCw, GitGraph, Sparkles, CheckCircle2, ArrowRight,
} from "lucide-react";
import {
  CLAIMS, reasonsForDept, STATUS_COLORS, type Claim,
} from "@/lib/claims";

const QUESTION = "Why are cardiology claims denied most often?";
const CARDIO = CLAIMS.filter((c) => c.dept === "Cardiology");
const CARDIO_DIST = reasonsForDept("Cardiology");
const TOP = CARDIO_DIST[0];
const SAMPLE: Claim[] = CARDIO.slice(0, 3);
const SCORES = [
  { sparse: 0.29, dense: 0.33, fused: 0.31 },
  { sparse: 0.22, dense: 0.27, fused: 0.25 },
  { sparse: 0.18, dense: 0.24, fused: 0.21 },
];

const STAGES = [
  { key: "ingest", label: "Ingest", sub: "watchdog", icon: FileSpreadsheet, accent: "#2dd4bf" },
  { key: "validate", label: "Validate", sub: "schema", icon: ShieldCheck, accent: "#2dd4bf" },
  { key: "dedup", label: "Dedup", sub: "claim_id", icon: Copy, accent: "#2dd4bf" },
  { key: "route", label: "Route", sub: "agentic", icon: Split, accent: "#22d3ee" },
  { key: "retrieve", label: "Retrieve", sub: "hybrid RRF", icon: ScanSearch, accent: "#22d3ee" },
  { key: "reflect", label: "Reflect", sub: "confidence", icon: RefreshCw, accent: "#fbbf24" },
  { key: "graph", label: "Graph", sub: "fallback", icon: GitGraph, accent: "#a78bfa" },
  { key: "synth", label: "Synthesize", sub: "grounded", icon: Sparkles, accent: "#34d399" },
] as const;

const STEP_MS = 2800;

export default function ClaimsPipeline() {
  const [stage, setStage] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => setStage((s) => (s + 1) % STAGES.length), STEP_MS);
    return () => clearTimeout(t);
  }, [stage, playing]);

  const accent = STAGES[stage].accent;
  const progress = (stage / (STAGES.length - 1)) * 100;

  return (
    <div className="panel overflow-hidden p-5 sm:p-6">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Live pipeline · a question&apos;s journey</h3>
          <p className="mt-0.5 text-xs text-slate-400">
            <span className="font-mono text-slate-300">&ldquo;{QUESTION}&rdquo;</span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button onClick={() => setPlaying((p) => !p)} className="grid h-8 w-8 place-items-center rounded-lg border border-white/15 text-slate-300 transition hover:bg-white/5" aria-label={playing ? "Pause" : "Play"}>
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button onClick={() => { setStage(0); setPlaying(true); }} className="grid h-8 w-8 place-items-center rounded-lg border border-white/15 text-slate-300 transition hover:bg-white/5" aria-label="Restart">
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      {/* rail */}
      <div className="relative mb-3 h-1 w-full rounded-full bg-white/8">
        <motion.div className="absolute left-0 top-0 h-full rounded-full" style={{ background: "linear-gradient(90deg,#2dd4bf,#22d3ee 45%,#fbbf24 68%,#a78bfa 85%,#34d399)" }} animate={{ width: `${progress}%` }} transition={{ duration: 0.6 }} />
        <motion.div className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" animate={{ left: `${progress}%`, boxShadow: `0 0 0 2px ${accent}, 0 0 14px ${accent}` }} transition={{ duration: 0.6 }} />
      </div>
      <div className="mb-5 grid grid-cols-8 gap-1">
        {STAGES.map((s, i) => (
          <button key={s.key} onClick={() => { setStage(i); setPlaying(false); }} className="group flex flex-col items-center gap-1">
            <s.icon size={14} className="transition" style={{ color: i === stage ? s.accent : i < stage ? "#64748b" : "#334155" }} />
            <span className="text-[8px] font-medium sm:text-[10px]" style={{ color: i === stage ? "#e2e8f0" : "#64748b" }}>{s.label}</span>
          </button>
        ))}
      </div>

      <div className="mb-3 flex items-center justify-between">
        <span className="inline-flex items-center gap-2 font-mono text-xs" style={{ color: accent }}>
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: accent }} />
          {STAGES[stage].label} · {STAGES[stage].sub}
        </span>
        <span className="font-mono text-[11px] text-slate-500">{String(stage + 1).padStart(2, "0")} / {String(STAGES.length).padStart(2, "0")}</span>
      </div>

      <div className="relative h-[300px] overflow-hidden rounded-xl border border-white/10 bg-ink-800/60 p-4">
        <AnimatePresence mode="wait">
          <motion.div key={STAGES[stage].key} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.32 }} className="h-full">
            <StageView stage={STAGES[stage].key} />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");

function StageView({ stage }: { stage: string }) {
  switch (stage) {
    case "ingest": return <Ingest />;
    case "validate": return <Validate />;
    case "dedup": return <Dedup />;
    case "route": return <Route />;
    case "retrieve": return <Retrieve />;
    case "reflect": return <Reflect />;
    case "graph": return <Graph />;
    case "synth": return <Synth />;
    default: return null;
  }
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full flex-col justify-center gap-3">{children}</div>;
}
function Tag({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <div className="inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium" style={{ background: `${color}1a`, color }}>
      {children}
    </div>
  );
}

function Ingest() {
  return (
    <Center>
      <Tag color="#2dd4bf"><Eye size={12} /> watchdog · data/ directory</Tag>
      <motion.div initial={{ y: -22, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 18 }}
        className="flex items-center gap-3 rounded-lg border border-brand/30 bg-brand/5 p-3">
        <FileSpreadsheet size={22} className="text-brand-light" />
        <div className="flex-1">
          <div className="font-mono text-[13px] text-slate-100">denials_2024_11.csv</div>
          <div className="font-mono text-[11px] text-slate-400">detected · 42 new rows · 9 columns</div>
        </div>
        <span className="h-2 w-2 animate-pulse rounded-full bg-brand-light" />
      </motion.div>
      <div className="space-y-1.5">
        {[68, 90, 74].map((w, i) => (
          <motion.div key={i} className="h-2 rounded-full bg-white/10" initial={{ width: 0 }} animate={{ width: `${w}%` }} transition={{ delay: 0.3 + i * 0.12 }} />
        ))}
      </div>
      <p className="text-xs text-slate-400">A new claims file lands; the daemon picks it up automatically. No manual trigger.</p>
    </Center>
  );
}

function Validate() {
  const cols = ["claim_id", "patient_id", "patient_age", "payer", "department", "amount", "denial_reason", "status", "service_date"];
  return (
    <Center>
      <Tag color="#2dd4bf"><ShieldCheck size={12} /> schema validation</Tag>
      <div className="grid grid-cols-3 gap-1.5">
        {cols.map((c, i) => (
          <motion.div key={c} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.06 }}
            className="flex items-center gap-1.5 rounded-md border border-emerald-500/25 bg-emerald-500/5 px-2 py-1.5">
            <CheckCircle2 size={12} className="shrink-0 text-paid" />
            <span className="truncate font-mono text-[10px] text-slate-300">{c}</span>
          </motion.div>
        ))}
      </div>
      <p className="text-xs text-slate-400">All 9 required columns present and typed. Malformed files are rejected before merge.</p>
    </Center>
  );
}

function Dedup() {
  return (
    <Center>
      <Tag color="#2dd4bf"><Copy size={12} /> de-duplicate on claim_id</Tag>
      <div className="flex items-center gap-3">
        <div className="space-y-1">
          <div className="rounded bg-white/5 px-2 py-1 font-mono text-[10px] text-slate-400 line-through">C000142 · dup</div>
          <div className="rounded bg-white/5 px-2 py-1 font-mono text-[10px] text-slate-400 line-through">C000142 · dup</div>
        </div>
        <ArrowRight size={16} className="text-slate-500" />
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.25 }}
          className="rounded border border-brand/30 bg-brand/5 px-2.5 py-1.5 font-mono text-[11px] text-brand-light">C000142 · canonical</motion.div>
      </div>
      <div className="mt-1 rounded-lg border border-white/10 bg-white/[0.02] p-3 font-mono text-[11px] text-slate-300">
        merged → <span className="text-slate-100">300</span> canonical rows · rebuilding{" "}
        <span className="text-vector">vector</span> + <span className="text-graph">graph</span> indexes…
      </div>
      <p className="text-xs text-slate-400">Duplicates collapse to a single record; both indexes rebuild from the canonical set.</p>
    </Center>
  );
}

function Route() {
  return (
    <Center>
      <Tag color="#22d3ee"><Split size={12} /> agentic router · heuristic</Tag>
      <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
        <p className="mb-2 font-mono text-[11px] text-slate-400">scanning for route markers…</p>
        <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
          {["connected", "relationship", "compare", "across"].map((k, i) => (
            <motion.span key={k} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.12 }}
              className="rounded bg-white/5 px-2 py-0.5 text-slate-500">{k} <span className="text-denied">✕</span></motion.span>
          ))}
        </div>
      </div>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }}
        className="flex items-center justify-between rounded-lg border border-vector/30 bg-vector/5 px-3 py-2.5">
        <span className="font-mono text-sm font-semibold text-vector">→ VECTOR route</span>
        <span className="font-mono text-[11px] text-slate-400">confidence 0.75</span>
      </motion.div>
      <p className="text-xs text-slate-400">No relationship markers found → defaults to hybrid vector retrieval.</p>
    </Center>
  );
}

function Bar({ label, v, color, delay }: { label: string; v: number; color: string; delay: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 shrink-0 font-mono text-[9px] text-slate-500">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/8">
        <motion.div className="h-full rounded-full" style={{ background: color }} initial={{ width: 0 }} animate={{ width: `${v * 100}%` }} transition={{ delay, duration: 0.5 }} />
      </div>
      <span className="w-8 text-right font-mono text-[9px] text-slate-400">{v.toFixed(2)}</span>
    </div>
  );
}

function Retrieve() {
  return (
    <Center>
      <Tag color="#22d3ee"><ScanSearch size={12} /> hybrid retrieval · TF-IDF + dense → RRF</Tag>
      <div className="space-y-2">
        {SAMPLE.map((c, i) => (
          <motion.div key={c.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}
            className="rounded-lg border border-white/10 bg-white/[0.02] p-2">
            <div className="mb-1 truncate font-mono text-[10px] text-slate-400">{c.id} · {c.payer} · {c.reason}</div>
            <Bar label="sparse" v={SCORES[i].sparse} color="#22d3ee" delay={0.1 + i * 0.05} />
            <Bar label="dense" v={SCORES[i].dense} color="#0891b2" delay={0.16 + i * 0.05} />
            <Bar label="fused" v={SCORES[i].fused} color="#64748b" delay={0.22 + i * 0.05} />
          </motion.div>
        ))}
      </div>
      <p className="text-xs text-slate-400">Top fused score is only <span className="text-pending">0.31</span>; an aggregate question doesn&apos;t match any single row well.</p>
    </Center>
  );
}

function Reflect() {
  return (
    <Center>
      <Tag color="#fbbf24"><RefreshCw size={12} /> self-reflection · confidence check</Tag>
      <div className="rounded-lg border border-pending/30 bg-pending/5 p-3 font-mono text-[11px] text-slate-200">
        top fused = <span className="text-pending">0.31</span> &lt; threshold 0.34 → <span className="text-pending">low confidence</span>
      </div>
      <div className="flex items-center gap-2">
        <div className="rounded bg-white/5 px-2 py-1.5 font-mono text-[10px] text-slate-400">&ldquo;why cardiology denied most&rdquo;</div>
        <ArrowRight size={15} className="text-pending" />
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}
          className="rounded border border-pending/30 bg-pending/5 px-2 py-1.5 font-mono text-[10px] text-pending">
          rewrite → dept=Cardiology · agg(reason)
        </motion.div>
      </div>
      <p className="text-xs text-slate-400">The agent rewrites the query with the extracted constraint and retries via the graph index instead of guessing.</p>
    </Center>
  );
}

function Graph() {
  const top = CARDIO_DIST.slice(0, 4);
  return (
    <Center>
      <Tag color="#a78bfa"><GitGraph size={12} /> GraphRAG · aggregate over Cardiology</Tag>
      <div className="flex items-center gap-3">
        <div className="grid h-14 w-14 shrink-0 place-items-center rounded-full border border-graph/40 bg-graph/10 text-center font-mono text-[10px] leading-tight text-graph">
          Cardio<br />logy
        </div>
        <div className="flex-1 space-y-1.5">
          {top.map((r, i) => (
            <motion.div key={r.label} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.1 }}
              className="grid grid-cols-[1fr_auto] items-center gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[9px] text-slate-500">DENIED_FOR</span>
                <span className="h-px flex-1" style={{ background: r.color, opacity: 0.5 }} />
                <span className="truncate font-mono text-[11px] text-slate-200">{r.label}</span>
              </div>
              <span className="font-mono text-[11px]" style={{ color: r.color }}>{r.count}</span>
            </motion.div>
          ))}
        </div>
      </div>
      <p className="text-xs text-slate-400">Traversing PAYER → SEES_DENIALS_IN → Cardiology → DENIED_FOR yields a grounded reason distribution.</p>
    </Center>
  );
}

function Synth() {
  return (
    <Center>
      <Tag color="#34d399"><Sparkles size={12} /> grounded synthesis</Tag>
      <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3.5">
        <p className="text-[13px] leading-relaxed text-slate-100">
          Across {CARDIO.length} Cardiology claims, the leading denial reason is{" "}
          <span className="font-semibold" style={{ color: TOP.color }}>&ldquo;{TOP.label}&rdquo;</span>{" "}
          (<span className="font-semibold text-slate-100">{TOP.count}</span>, {TOP.pct}%)
          <sup className="ml-0.5 rounded bg-brand px-1 text-[9px] font-bold text-ink-900">1</sup>.
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {CARDIO.filter((c) => c.reason === TOP.label).slice(0, 4).map((c) => (
          <span key={c.id} className="chip !text-[10px]">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS_COLORS[c.status] }} />
            {c.id} · {money(c.amount)}
          </span>
        ))}
      </div>
      <p className="text-xs text-slate-400">The answer cites only real rows; every figure is recomputed from the dataset, never invented.</p>
    </Center>
  );
}

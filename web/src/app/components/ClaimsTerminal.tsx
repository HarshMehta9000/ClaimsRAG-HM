"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { TerminalSquare, CornerDownLeft } from "lucide-react";
import {
  answer, routeQuestion, EXAMPLES, STATS, STATUS_COLORS, PAYERS, DEPARTMENTS,
  type Bucket, type Claim,
} from "@/lib/claims";

type Kind = "prompt" | "sys" | "route" | "reflect" | "answer" | "bar" | "evidence" | "muted" | "err" | "banner";
interface Line {
  id: number;
  kind: Kind;
  text?: string;
  bucket?: Bucket;
  claim?: Claim;
  color?: string;
}

const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
let counter = 1;
const mk = (kind: Kind, text?: string, extra: Partial<Line> = {}): Line => ({ id: counter++, kind, text, ...extra });

const BANNER: Line[] = [
  mk("banner", "ClaimsRAG Pro · claims terminal  v1.0"),
  mk("muted", `${STATS.claims} claims · ${STATS.payers} payers · ${STATS.departments} departments · offline-first`),
  mk("muted", "Type a question, or `help`. Try: claims ask \"Why are cardiology claims denied most often?\""),
];

function build(cmd: string): Line[] {
  const raw = cmd.trim();
  if (!raw) return [];
  const lower = raw.toLowerCase();

  if (lower === "help") {
    return [
      mk("sys", "commands:"),
      mk("muted", "  claims ask \"<question>\"   run the full pipeline on a question"),
      mk("muted", "  <question>                same as `claims ask`"),
      mk("muted", "  route \"<question>\"        show only the agentic route decision"),
      mk("muted", "  examples                  list example questions"),
      mk("muted", "  stats                     dataset summary"),
      mk("muted", "  clear                     clear the screen"),
    ];
  }
  if (lower === "examples") {
    return [mk("sys", "example questions:"), ...EXAMPLES.map((e) => mk("muted", "  • " + e))];
  }
  if (lower === "stats") {
    return [
      mk("sys", "dataset:"),
      mk("muted", `  claims=${STATS.claims}  denied=${STATS.denied}  appealed=${STATS.appealed}`),
      mk("muted", `  payers=${PAYERS.join(", ")}`),
      mk("muted", `  departments=${DEPARTMENTS.join(", ")}`),
      mk("muted", `  billed=${money(STATS.totalDollars)}  denied$=${money(STATS.deniedDollars)}`),
    ];
  }
  if (lower.startsWith("route ")) {
    const q = raw.slice(6).replace(/^["']|["']$/g, "");
    const d = routeQuestion(q);
    return [
      mk("route", `router ▸ ${d.route.toUpperCase()}  ·  confidence ${d.confidence.toFixed(2)}`, { color: d.route === "graph" ? "#a78bfa" : "#22d3ee" }),
      mk("muted", "  " + d.rationale),
    ];
  }

  // treat as a question
  let q = raw;
  const m = raw.match(/^claims\s+ask\s+(.*)$/i);
  if (m) q = m[1];
  q = q.replace(/^["']|["']$/g, "");

  const r = answer(q);
  const out: Line[] = [];
  out.push(mk("route", `router ▸ ${r.route.toUpperCase()}  ·  confidence ${r.confidence.toFixed(2)}`, { color: r.route === "graph" ? "#a78bfa" : "#22d3ee" }));
  out.push(mk("muted", "  " + r.rationale));
  if (r.reflected) out.push(mk("reflect", "↻ self-reflection ▸ low confidence, rewrote query and fell back to graph"));

  // simulated pipeline steps
  if (r.route === "graph") {
    out.push(mk("sys", "▸ traversing knowledge graph…"));
  } else {
    out.push(mk("sys", "▸ hybrid retrieve · TF-IDF + dense → RRF…"));
  }
  out.push(mk("sys", "▸ synthesizing grounded answer…"));

  for (const t of r.text) out.push(mk("answer", t));

  if (r.breakdown && r.breakdown.length) {
    out.push(mk("muted", r.breakdownTitle ? `  ${r.breakdownTitle}:` : "  breakdown:"));
    const max = Math.max(...r.breakdown.map((b) => b.count), 1);
    for (const b of r.breakdown) out.push(mk("bar", undefined, { bucket: { ...b, pct: Math.round((b.count / max) * 100) } }));
  }
  if (r.evidence.length) {
    out.push(mk("muted", "  evidence:"));
    for (const c of r.evidence.slice(0, 4)) out.push(mk("evidence", undefined, { claim: c }));
  }
  return out;
}

export default function ClaimsTerminal() {
  const [lines, setLines] = useState<Line[]>(BANNER);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [hist, setHist] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);

  const queue = useRef<Line[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [lines]);

  const drain = useCallback(() => {
    const next = queue.current.shift();
    if (!next) { setBusy(false); return; }
    setLines((ls) => [...ls, next]);
    const delay = next.kind === "sys" ? 300 : next.kind === "route" || next.kind === "reflect" ? 240 : next.kind === "answer" ? 120 : 70;
    timer.current = setTimeout(drain, delay);
  }, []);

  const run = useCallback((cmd: string) => {
    const trimmed = cmd.trim();
    setLines((ls) => [...ls, mk("prompt", trimmed)]);
    if (trimmed) {
      setHist((h) => [...h, trimmed]);
      setHistIdx(-1);
    }
    if (trimmed.toLowerCase() === "clear") {
      queue.current = [];
      if (timer.current) clearTimeout(timer.current);
      setLines([]);
      setBusy(false);
      return;
    }
    const built = build(trimmed);
    if (built.length === 0) return;
    queue.current.push(...built);
    setBusy(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(drain, 120);
  }, [drain]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !busy) {
      run(input);
      setInput("");
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!hist.length) return;
      const ni = histIdx === -1 ? hist.length - 1 : Math.max(0, histIdx - 1);
      setHistIdx(ni); setInput(hist[ni]);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (histIdx === -1) return;
      const ni = histIdx + 1;
      if (ni >= hist.length) { setHistIdx(-1); setInput(""); } else { setHistIdx(ni); setInput(hist[ni]); }
    }
  };

  return (
    <section id="terminal" className="container-x py-16 sm:py-20">
      <div className="mx-auto max-w-2xl text-center">
        <div className="eyebrow mb-3 justify-center"><TerminalSquare size={13} /> chatbot · a claims CLI</div>
        <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Interrogate the denials</h2>
        <p className="mt-4 text-slate-300">
          The same pipeline, at your fingertips. Ask in plain English; watch the router pick an engine,
          reflect when unsure, and answer from real rows. Nothing is invented; every number is recomputed live.
        </p>
      </div>

      <div className="mx-auto mt-9 max-w-3xl">
        <div className="panel overflow-hidden p-0" onClick={() => inputRef.current?.focus()}>
          <div className="flex items-center gap-2 border-b border-white/10 bg-ink-800/80 px-4 py-2.5">
            <span className="h-3 w-3 rounded-full bg-denied/80" />
            <span className="h-3 w-3 rounded-full bg-pending/80" />
            <span className="h-3 w-3 rounded-full bg-paid/80" />
            <span className="ml-2 font-mono text-[11px] text-slate-400">claims@ragpro:~/ClaimsRAG-HM</span>
            <span className="ml-auto font-mono text-[11px]" style={{ color: busy ? "#fbbf24" : "#34d399" }}>{busy ? "● running" : "● ready"}</span>
          </div>

          <div ref={scroller} className="scroll-thin h-[400px] overflow-y-auto px-4 py-3 font-mono text-[12.5px] leading-relaxed">
            {lines.map((l) => <LineView key={l.id} l={l} />)}
            {!busy && (
              <div className="flex items-center gap-2 pt-0.5">
                <span className="text-brand-light">claims@ragpro</span>
                <span className="text-slate-500">$</span>
                <input
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={onKey}
                  autoFocus
                  spellCheck={false}
                  className="flex-1 bg-transparent text-slate-100 caret-brand-light outline-none placeholder:text-slate-600"
                  placeholder='ask a question, or type help'
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 bg-ink-800/50 px-3 py-2.5">
            <span className="mr-1 font-mono text-[10px] text-slate-500">try:</span>
            {EXAMPLES.slice(0, 4).map((e) => (
              <button
                key={e}
                disabled={busy}
                onClick={() => run(e)}
                className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 font-mono text-[10.5px] text-slate-300 transition hover:border-brand/40 hover:text-brand-light disabled:opacity-40"
              >
                {e.length > 34 ? e.slice(0, 33) + "…" : e}
              </button>
            ))}
            <span className="ml-auto hidden items-center gap-1 font-mono text-[10px] text-slate-600 sm:flex">
              <CornerDownLeft size={11} /> run · ↑↓ history
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function LineView({ l }: { l: Line }) {
  if (l.kind === "prompt")
    return (
      <div className="flex items-center gap-2 pt-1.5">
        <span className="text-brand-light">claims@ragpro</span><span className="text-slate-500">$</span>
        <span className="text-slate-100">{l.text}</span>
      </div>
    );
  if (l.kind === "banner")
    return <div className="text-brand-light">{l.text}</div>;
  if (l.kind === "muted")
    return <div className="whitespace-pre-wrap text-slate-500">{l.text}</div>;
  if (l.kind === "sys")
    return <div className="text-slate-400">{l.text}</div>;
  if (l.kind === "route")
    return <div className="font-semibold" style={{ color: l.color }}>{l.text}</div>;
  if (l.kind === "reflect")
    return <div className="text-pending">{l.text}</div>;
  if (l.kind === "answer")
    return <div className="whitespace-pre-wrap text-slate-100">{l.text}</div>;
  if (l.kind === "err")
    return <div className="text-denied">{l.text}</div>;
  if (l.kind === "bar" && l.bucket) {
    const b = l.bucket;
    return (
      <div className="grid grid-cols-[150px_1fr_auto] items-center gap-2 pl-2">
        <span className="truncate text-slate-300">{b.label}</span>
        <span className="flex h-2 overflow-hidden rounded-full bg-white/5">
          <span className="h-full rounded-full" style={{ width: `${b.pct}%`, background: b.color }} />
        </span>
        <span className="w-6 text-right text-slate-400">{b.count}</span>
      </div>
    );
  }
  if (l.kind === "evidence" && l.claim) {
    const c = l.claim;
    return (
      <div className="flex items-center gap-2 pl-2 text-[11.5px]">
        <span className="text-slate-500">{c.id}</span>
        <span className="text-slate-300">{c.payer}/{c.dept}</span>
        <span className="text-slate-400">{money(c.amount)}</span>
        <span style={{ color: STATUS_COLORS[c.status] }}>{c.status}</span>
        <span className="truncate text-slate-500">&ldquo;{c.reason}&rdquo;</span>
      </div>
    );
  }
  return null;
}

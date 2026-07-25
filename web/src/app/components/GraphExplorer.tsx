"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { GitGraph, MousePointerClick } from "lucide-react";
import {
  PAYERS, CLAIMS, deptsForPayer, reasonsForPayer, DEPT_COLORS, REASON_COLORS,
} from "@/lib/claims";

const W = 720;
const H = 470;
const CX = 360;
const CY = 235;

function topReasonForPayerDept(payer: string, dept: string) {
  const rows = CLAIMS.filter((c) => c.payer === payer && c.dept === dept);
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.reason, (m.get(r.reason) ?? 0) + 1);
  const sorted = Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  return { reason: sorted[0]?.[0] ?? null, count: sorted[0]?.[1] ?? 0, total: rows.length };
}

export default function GraphExplorer() {
  const [payer, setPayer] = useState(PAYERS.includes("Aetna") ? "Aetna" : PAYERS[0]);
  const [selDept, setSelDept] = useState<string | null>(null);

  const depts = useMemo(() => deptsForPayer(payer).slice(0, 5), [payer]);
  const reasons = useMemo(() => reasonsForPayer(payer).slice(0, 6), [payer]);
  const maxDept = Math.max(...depts.map((d) => d.count), 1);
  const maxReason = Math.max(...reasons.map((r) => r.count), 1);

  const deptPos = (i: number, n: number) => ({ x: 128, y: n === 1 ? CY : 78 + (i * (H - 156)) / (n - 1) });
  const reasonPos = (i: number, n: number) => ({ x: W - 128, y: n === 1 ? CY : 60 + (i * (H - 120)) / (n - 1) });

  const hop = selDept ? topReasonForPayerDept(payer, selDept) : null;
  const hopReasonIdx = hop?.reason ? reasons.findIndex((r) => r.label === hop.reason) : -1;

  return (
    <section id="graph" className="container-x py-16 sm:py-20">
      <div className="max-w-2xl">
        <div className="eyebrow mb-3"><GitGraph size={13} /> graphRAG · click to traverse</div>
        <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">The payer knowledge graph</h2>
        <p className="mt-4 text-slate-300">
          Vector search can&apos;t answer &ldquo;how are these connected?&rdquo;. The graph index links every{" "}
          <span className="text-graph">payer</span> to the <span className="text-vector">departments</span> it sees
          denials in and the <span className="text-brand-light">reasons</span> behind them. Pick a payer; click a
          department to traverse the multi-hop path <span className="font-mono text-xs">PAYER → DEPARTMENT → REASON</span>.
        </p>
      </div>

      <div className="mt-9 grid gap-5 lg:grid-cols-[190px_1fr]">
        <div className="panel h-fit p-4">
          <p className="mb-3 font-mono text-[11px] uppercase tracking-wider text-slate-500">payers</p>
          <div className="flex flex-wrap gap-1.5 lg:flex-col">
            {PAYERS.map((p) => (
              <button
                key={p}
                onClick={() => { setPayer(p); setSelDept(null); }}
                className={`rounded-lg px-3 py-2 text-left font-mono text-xs transition ${
                  payer === p
                    ? "border border-graph/50 bg-graph/10 text-graph"
                    : "border border-white/10 bg-white/[0.02] text-slate-300 hover:bg-white/[0.05]"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <p className="mt-4 flex items-center gap-1.5 text-[11px] text-slate-500">
            <MousePointerClick size={12} /> click a department node
          </p>
        </div>

        <div className="panel overflow-hidden p-0">
          <div className="gridline w-full overflow-x-auto">
            <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[560px]">
              {/* payer -> dept edges */}
              {depts.map((d, i) => {
                const p = deptPos(i, depts.length);
                const active = selDept === null || selDept === d.label;
                return (
                  <motion.path
                    key={`de-${payer}-${d.label}`}
                    d={`M ${CX} ${CY} C ${CX - 90} ${CY}, ${p.x + 90} ${p.y}, ${p.x} ${p.y}`}
                    stroke={DEPT_COLORS[d.label]}
                    strokeWidth={1 + (d.count / maxDept) * 5}
                    fill="none"
                    initial={{ pathLength: 0, opacity: 0 }}
                    animate={{ pathLength: 1, opacity: active ? 0.7 : 0.12 }}
                    transition={{ duration: 0.7, delay: i * 0.05 }}
                  />
                );
              })}
              {/* payer -> reason edges */}
              {reasons.map((r, i) => {
                const p = reasonPos(i, reasons.length);
                const active = hopReasonIdx === -1 || hopReasonIdx === i;
                return (
                  <motion.path
                    key={`re-${payer}-${r.label}`}
                    d={`M ${CX} ${CY} C ${CX + 90} ${CY}, ${p.x - 90} ${p.y}, ${p.x} ${p.y}`}
                    stroke={REASON_COLORS[r.label]}
                    strokeWidth={1 + (r.count / maxReason) * 5}
                    fill="none"
                    initial={{ pathLength: 0, opacity: 0 }}
                    animate={{ pathLength: 1, opacity: active ? 0.6 : 0.1 }}
                    transition={{ duration: 0.7, delay: i * 0.05 }}
                  />
                );
              })}

              {/* multi-hop dept -> reason edge (dashed) */}
              {selDept && hopReasonIdx >= 0 && (() => {
                const di = depts.findIndex((d) => d.label === selDept);
                const dp = deptPos(di, depts.length);
                const rp = reasonPos(hopReasonIdx, reasons.length);
                return (
                  <motion.line
                    key={`hop-${payer}-${selDept}`}
                    x1={dp.x} y1={dp.y} x2={rp.x} y2={rp.y}
                    stroke="#f8fafc" strokeWidth={1.6} strokeDasharray="4 4"
                    initial={{ pathLength: 0, opacity: 0 }}
                    animate={{ pathLength: 1, opacity: 0.85 }}
                    transition={{ duration: 0.6 }}
                  />
                );
              })()}

              {/* dept nodes */}
              {depts.map((d, i) => {
                const p = deptPos(i, depts.length);
                const sel = selDept === d.label;
                return (
                  <g key={`dn-${d.label}`} onClick={() => setSelDept(sel ? null : d.label)} style={{ cursor: "pointer" }}>
                    <motion.circle
                      cx={p.x} cy={p.y} r={sel ? 11 : 8}
                      fill="#04070a" stroke={DEPT_COLORS[d.label]} strokeWidth={sel ? 3 : 2}
                      initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.25 + i * 0.05, type: "spring", stiffness: 300, damping: 20 }}
                      style={{ transformOrigin: `${p.x}px ${p.y}px` }}
                    />
                    <text x={p.x - 16} y={p.y - 10} textAnchor="end" className="fill-slate-200 font-mono" fontSize={12}>{d.label}</text>
                    <text x={p.x - 16} y={p.y + 5} textAnchor="end" className="fill-slate-500 font-mono" fontSize={10}>{d.count} claims</text>
                  </g>
                );
              })}

              {/* reason nodes */}
              {reasons.map((r, i) => {
                const p = reasonPos(i, reasons.length);
                const isHop = hopReasonIdx === i;
                return (
                  <g key={`rn-${r.label}`}>
                    <motion.circle
                      cx={p.x} cy={p.y} r={isHop ? 9 : 6}
                      fill={isHop ? REASON_COLORS[r.label] : "#04070a"} stroke={REASON_COLORS[r.label]} strokeWidth={2}
                      initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.3 + i * 0.05, type: "spring", stiffness: 300, damping: 20 }}
                      style={{ transformOrigin: `${p.x}px ${p.y}px` }}
                    />
                    <text x={p.x + 15} y={p.y - 2} textAnchor="start" className="fill-slate-200 font-mono" fontSize={11}>{r.label}</text>
                    <text x={p.x + 15} y={p.y + 11} textAnchor="start" className="fill-slate-500 font-mono" fontSize={9.5}>{r.count}</text>
                  </g>
                );
              })}

              {/* payer node */}
              <g>
                <motion.circle cx={CX} cy={CY} r={34} fill="#100a1e" stroke="#a78bfa" strokeWidth={2.5}
                  initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 220, damping: 18 }}
                  style={{ transformOrigin: `${CX}px ${CY}px` }} />
                <circle cx={CX} cy={CY} r={44} fill="none" stroke="#a78bfa" strokeWidth={1} opacity={0.25} />
                <text x={CX} y={CY - 3} textAnchor="middle" className="fill-graph font-mono font-bold" fontSize={14}>{payer}</text>
                <text x={CX} y={CY + 13} textAnchor="middle" className="fill-slate-400 font-mono" fontSize={9}>PAYER</text>
              </g>

              {/* schema legend */}
              <text x={128} y={26} textAnchor="middle" className="fill-slate-500 font-mono" fontSize={10}>SEES_DENIALS_IN</text>
              <text x={W - 128} y={26} textAnchor="middle" className="fill-slate-500 font-mono" fontSize={10}>DENIED_FOR</text>
            </svg>
          </div>

          <div className="border-t border-white/10 px-5 py-3">
            {hop && hop.reason ? (
              <p className="text-[13px] text-slate-200">
                <span className="font-mono text-graph">{payer}</span> → <span className="font-mono text-vector">{selDept}</span>:
                {" "}top reason is <span className="font-mono" style={{ color: REASON_COLORS[hop.reason] }}>&ldquo;{hop.reason}&rdquo;</span>{" "}
                ({hop.count} of {hop.total} claims). <span className="text-slate-500">A multi-hop path plain vector search can&apos;t resolve.</span>
              </p>
            ) : (
              <p className="text-[13px] text-slate-400">
                <span className="text-slate-200 font-medium">{payer}</span> sees denials across {depts.length} departments;
                {" "}leading reason overall is <span className="font-mono" style={{ color: reasons[0]?.color }}>&ldquo;{reasons[0]?.label}&rdquo;</span>. Click a department to traverse deeper.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

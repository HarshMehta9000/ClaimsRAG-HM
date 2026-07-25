"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Boxes, Crosshair, Loader2 } from "lucide-react";
import {
  DEPT_CENTERS, DEPT_COLORS, EMBEDDED, nearestInSpace, reasonsForDept, STATUS_COLORS,
} from "@/lib/claims";

const VectorScene = dynamic(() => import("./VectorScene"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-slate-500">
      <Loader2 className="animate-spin" size={22} />
    </div>
  ),
});

type V3 = [number, number, number];

const QUERIES: { q: string; dept: string }[] = [
  { q: "Why are cardiology claims denied?", dept: "Cardiology" },
  { q: "What denies oncology claims?", dept: "Oncology" },
  { q: "Common pediatrics denial reasons?", dept: "Pediatrics" },
  { q: "What causes radiology denials?", dept: "Radiology" },
  { q: "Ophthalmology denial patterns?", dept: "Ophthalmology" },
];

const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export default function VectorSearch() {
  const [idx, setIdx] = useState(0);
  const dept = QUERIES[idx].dept;

  const queryPos = useMemo<V3>(() => {
    const c = DEPT_CENTERS[dept];
    return [c[0] * 0.86, c[1] * 0.86, c[2] * 0.86];
  }, [dept]);

  const retrieved = useMemo(() => nearestInSpace(queryPos, 6), [queryPos]);
  const topReason = useMemo(() => reasonsForDept(dept)[0], [dept]);

  const rows = retrieved.map((i) => {
    const e = EMBEDDED[i];
    return { c: e.claim, d: dist(e.pos, queryPos) };
  });

  return (
    <section id="vector" className="container-x py-16 sm:py-20">
      <div className="max-w-2xl">
        <div className="eyebrow mb-3"><Boxes size={13} /> interactive · drag to orbit</div>
        <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">The denial embedding space</h2>
        <p className="mt-4 text-slate-300">
          Every dot is a real claim, positioned by its embedding. Semantically similar claims sit
          together and cluster by department. Ask a question; its vector lands in the space, a radar
          sweep fires, and curved arcs trace the nearest neighbors the retriever hands to the synthesizer.
        </p>
      </div>

      <div className="mt-9 grid gap-5 lg:grid-cols-5">
        <div className="panel relative overflow-hidden p-0 lg:col-span-3">
          <div className="h-[380px] w-full sm:h-[500px]">
            <VectorScene queryPos={queryPos} retrieved={retrieved} />
          </div>
          <div className="pointer-events-none absolute bottom-3 left-3 flex max-w-[92%] flex-wrap gap-x-2.5 gap-y-1 rounded-lg bg-black/45 px-3 py-2 backdrop-blur">
            {Object.entries(DEPT_COLORS).map(([d, c]) => (
              <span key={d} className="flex items-center gap-1 font-mono text-[10px] text-slate-300">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} /> {d}
              </span>
            ))}
            <span className="flex items-center gap-1 font-mono text-[10px] text-slate-300">
              <Crosshair size={10} className="text-vector" /> query
            </span>
          </div>
        </div>

        <div className="panel flex flex-col gap-4 p-5 lg:col-span-2">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">query vector</p>
            <p className="mt-0.5 font-medium text-slate-100">{QUERIES[idx].q}</p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUERIES.map((qq, i) => (
              <button
                key={qq.dept}
                onClick={() => setIdx(i)}
                className={`rounded-lg px-2.5 py-1.5 font-mono text-[11px] transition ${
                  idx === i ? "text-ink-900" : "border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.06]"
                }`}
                style={idx === i ? { background: DEPT_COLORS[qq.dept] } : undefined}
              >
                {qq.dept}
              </button>
            ))}
          </div>

          <div>
            <p className="mb-2 font-mono text-[11px] uppercase tracking-wider text-slate-500">retrieved · nearest 6</p>
            <ul className="space-y-1.5">
              {rows.map((r, i) => (
                <li key={r.c.id} className="flex items-center gap-2 rounded-lg border border-white/8 bg-white/[0.02] px-2.5 py-1.5">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: DEPT_COLORS[r.c.dept] }} />
                  <span className="font-mono text-[11px] text-slate-400">[{i + 1}]</span>
                  <span className="flex-1 truncate font-mono text-[11px] text-slate-200">{r.c.id} · {r.c.reason}</span>
                  <span className="flex items-center gap-1 font-mono text-[10px]" style={{ color: STATUS_COLORS[r.c.status] }}>
                    {r.c.status}
                  </span>
                  <span className="w-9 text-right font-mono text-[10px] text-slate-500">{r.d.toFixed(2)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-auto rounded-xl border border-brand/20 bg-brand/[0.06] p-3.5">
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">grounded answer</p>
            <p className="mt-1 text-[13px] leading-relaxed text-slate-100">
              Nearest neighbors in {dept} are dominated by{" "}
              <span className="font-semibold" style={{ color: topReason.color }}>&ldquo;{topReason.label}&rdquo;</span>{" "}
              ({topReason.count} of {reasonsForDept(dept).reduce((s, b) => s + b.count, 0)} · {topReason.pct}%).
            </p>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500">
            Distances are true Euclidean nearest-neighbor over the embedding. Production swaps this for dense
            vectors (BGE / E5) in a FAISS / HNSW index, fused with BM25 via RRF.
          </p>
        </div>
      </div>
    </section>
  );
}

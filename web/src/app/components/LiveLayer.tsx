"use client";

import { useEffect, useRef, useState } from "react";
import { Activity } from "lucide-react";
import { CLAIMS, PAYERS, DEPARTMENTS, REASONS } from "@/lib/claims";

const rand = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const ri = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo));

type Ev = { t: string; c: string };

function makeEvent(): Ev {
  const c = rand(CLAIMS);
  const p = rand(PAYERS), p2 = rand(PAYERS), d = rand(DEPARTMENTS), r = rand(REASONS);
  const ms = ri(48, 210);
  const pool: Ev[] = [
    { t: `ingest ▸ ${c.id} merged · dedup ok`, c: "#2dd4bf" },
    { t: `route ▸ vector · conf 0.${ri(70, 92)}`, c: "#22d3ee" },
    { t: `route ▸ graph · ${p}↔${p2}`, c: "#a78bfa" },
    { t: `graph ▸ ${p} → ${d}`, c: "#a78bfa" },
    { t: `retrieve ▸ top-5 · fused 0.${ri(60, 96)} · ${ms}ms`, c: "#22d3ee" },
    { t: `reflect ▸ conf 0.${ri(21, 33)} → graph`, c: "#fbbf24" },
    { t: `guardrail ▸ blocked PHI-exfil`, c: "#fb7185" },
    { t: `guardrail ▸ output clean · cited`, c: "#34d399" },
    { t: `eval ▸ PASS · grounded`, c: "#34d399" },
    { t: `synth ▸ ${d} answer · ${ms}ms`, c: "#2dd4bf" },
    { t: `redact ▸ pt_${ri(0x10000, 0xfffff).toString(16)} tokenized`, c: "#f472b6" },
    { t: `denied ▸ ${p} · ${r}`, c: "#fb7185" },
  ];
  return rand(pool);
}

const makeBatch = (n: number) => Array.from({ length: n }, makeEvent);
const fmt = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
};

export default function LiveLayer() {
  const base = useRef(ri(3, 9) * 3600 + ri(0, 3599)); // pretend it's been up a while
  const [up, setUp] = useState(base.current);
  const [qs, setQs] = useState(3.4);
  const [p95, setP95] = useState(128);
  const [batch, setBatch] = useState<Ev[]>(() => makeBatch(16));

  useEffect(() => {
    const t1 = setInterval(() => setUp((v) => v + 1), 1000);
    const t2 = setInterval(() => {
      setQs((v) => Math.max(0.8, Math.min(9.9, v + (Math.random() - 0.5) * 1.2)));
      setP95((v) => Math.max(70, Math.min(340, Math.round(v + (Math.random() - 0.5) * 40))));
    }, 1500);
    const t3 = setInterval(() => setBatch(makeBatch(16)), 7000);
    return () => { clearInterval(t1); clearInterval(t2); clearInterval(t3); };
  }, []);

  const track = [...batch, ...batch];

  return (
    <>
      {/* ambient scanline sweeping the page */}
      <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden" style={{ mixBlendMode: "screen" }}>
        <div className="absolute inset-x-0 h-24 animate-scan"
          style={{ background: "linear-gradient(to bottom, transparent, rgba(45,212,191,0.05) 45%, rgba(34,211,238,0.06) 55%, transparent)" }} />
      </div>

      {/* fixed live system bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-ink-900/90 backdrop-blur-md">
        <div className="flex h-8 items-center gap-3 px-3 font-mono text-[10.5px]">
          <span className="flex shrink-0 items-center gap-1.5 text-paid">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-paid opacity-70" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-paid" />
            </span>
            SYSTEM ONLINE
          </span>
          <span className="hidden shrink-0 text-slate-500 sm:inline">uptime {fmt(up)}</span>

          {/* scrolling event stream */}
          <div className="relative flex-1 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_6%,#000_94%,transparent)]">
            <div className="flex w-max animate-ticker items-center gap-6 whitespace-nowrap" style={{ animationDuration: "34s" }}>
              {track.map((e, i) => (
                <span key={i} className="inline-flex items-center gap-1.5" style={{ color: e.c }}>
                  <Activity size={9} /> {e.t}
                </span>
              ))}
            </div>
          </div>

          <span className="hidden shrink-0 text-vector sm:inline">{qs.toFixed(1)} q/s</span>
          <span className="shrink-0 text-brand-light">p95 {p95}ms</span>
        </div>
      </div>
    </>
  );
}

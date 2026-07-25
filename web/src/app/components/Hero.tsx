"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Terminal, Github, GitBranch, Boxes, ArrowRight } from "lucide-react";
import { CLAIMS, STATUS_COLORS, STATS, type Claim } from "@/lib/claims";

const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");

// A rolling window of claims to feel like a live denial feed.
function ClaimsConsole() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((v) => (v + 1) % CLAIMS.length), 1400);
    return () => clearInterval(t);
  }, []);
  const window: Claim[] = Array.from({ length: 6 }, (_, k) => CLAIMS[(i + k) % CLAIMS.length]);

  return (
    <div className="panel overflow-hidden p-0">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-denied/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-pending/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-paid/80" />
          <span className="ml-2 font-mono text-[11px] text-slate-400">denials.csv · live tail</span>
        </div>
        <span className="flex items-center gap-1.5 font-mono text-[11px] text-brand-light">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-light" /> streaming
        </span>
      </div>

      <div className="grid grid-cols-[auto_1fr_auto_auto] gap-x-3 px-4 pb-3 pt-2 font-mono text-[11px] text-slate-500">
        <span>claim</span><span>payer · dept</span><span className="text-right">amount</span><span className="text-right">status</span>
      </div>
      <div className="relative h-[228px] overflow-hidden px-2">
        <AnimatePresence initial={false}>
          {window.map((c, k) => (
            <motion.div
              key={c.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: k === 0 ? 1 : 0.55 + (5 - k) * 0.09, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.4 }}
              className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-3 rounded-md px-2 py-[7px] font-mono text-[12px]"
              style={{ background: k === 0 ? "rgba(45,212,191,0.06)" : "transparent" }}
            >
              <span className="text-slate-400">{c.id}</span>
              <span className="truncate text-slate-200">
                {c.payer} <span className="text-slate-500">·</span> <span className="text-slate-400">{c.dept}</span>
              </span>
              <span className="text-right text-slate-300">{money(c.amount)}</span>
              <span className="flex items-center justify-end gap-1.5 text-right">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS_COLORS[c.status] }} />
                <span style={{ color: STATUS_COLORS[c.status] }}>{c.status}</span>
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-ink-700 to-transparent" />
      </div>

      <div className="flex items-center justify-between border-t border-white/10 px-4 py-2.5 font-mono text-[11px] text-slate-400">
        <span>{STATS.claims} rows indexed</span>
        <span className="text-slate-500">vector + graph rebuilt on ingest</span>
      </div>
    </div>
  );
}

function LiveMetrics() {
  const [served, setServed] = useState(1284);
  const [p95, setP95] = useState(126);
  const [qpm, setQpm] = useState(214);
  useEffect(() => {
    const t = setInterval(() => {
      setServed((v) => v + Math.floor(Math.random() * 3) + 1);
      setP95((v) => Math.max(70, Math.min(320, Math.round(v + (Math.random() - 0.5) * 34))));
      setQpm((v) => Math.max(90, Math.min(480, Math.round(v + (Math.random() - 0.5) * 40))));
    }, 1800);
    return () => clearInterval(t);
  }, []);
  const items = [
    { k: "answers served", v: served.toLocaleString(), c: "#2dd4bf" },
    { k: "p95 latency", v: `${p95}ms`, c: "#22d3ee" },
    { k: "throughput", v: `${qpm}/min`, c: "#a78bfa" },
  ];
  return (
    <div className="mt-6 grid grid-cols-3 gap-2.5">
      {items.map((it) => (
        <div key={it.k} className="rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2">
          <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">{it.k}</div>
          <div className="font-mono text-base font-semibold tabular-nums" style={{ color: it.c }}>{it.v}</div>
        </div>
      ))}
    </div>
  );
}

export default function Hero() {
  return (
    <section id="top" className="relative">
      <div className="container-x grid items-center gap-10 pb-10 pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:pt-24">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
          <div className="eyebrow mb-5">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-light" />
            agentic · offline-first · graphRAG
          </div>
          <h1 className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-[3.35rem]">
            <span className="text-gradient">Ask hard questions</span>
            <br />
            of healthcare denials.
          </h1>
          <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-slate-300">
            <span className="font-medium text-slate-100">ClaimsRAG Pro</span> is a production-oriented RAG
            pipeline over claim-denial data. An agentic router sends each question to{" "}
            <span className="text-vector">hybrid vector retrieval</span> or a{" "}
            <span className="text-graph">GraphRAG knowledge graph</span>, self-reflects when confidence is low,
            and answers only from grounded evidence. This page is an interactive simulation of that system.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <a href="#terminal" className="btn-primary">
              <Terminal size={16} /> Open the claims terminal
            </a>
            <a href="#pipeline" className="btn-ghost">
              Watch the pipeline <ArrowRight size={15} />
            </a>
            <a
              href="https://github.com/HarshMehta9000/ClaimsRAG-HM"
              target="_blank"
              rel="noreferrer"
              className="btn-ghost"
            >
              <Github size={15} /> Repo
            </a>
          </div>

          <div className="mt-8 flex flex-wrap gap-2.5">
            <span className="chip"><Boxes size={12} className="text-brand-light" /> {STATS.claims} claims</span>
            <span className="chip">{STATS.payers} payers</span>
            <span className="chip">{STATS.departments} departments</span>
            <span className="chip">{STATS.reasons} denial reasons</span>
            <span className="chip"><GitBranch size={12} className="text-graph" /> vector + graph</span>
          </div>

          <LiveMetrics />
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.12 }}
        >
          <ClaimsConsole />
        </motion.div>
      </div>
    </section>
  );
}

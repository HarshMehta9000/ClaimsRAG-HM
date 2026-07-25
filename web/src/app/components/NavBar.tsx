"use client";

import { useEffect, useState } from "react";
import { Github, Activity } from "lucide-react";

const LINKS = [
  { href: "#pipeline", label: "Pipeline" },
  { href: "#vector", label: "Vector" },
  { href: "#graph", label: "Graph" },
  { href: "#terminal", label: "Terminal" },
  { href: "#security", label: "Security" },
];

export default function NavBar() {
  const [scrolled, setScrolled] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement;
      setScrolled(h.scrollTop > 8);
      const max = h.scrollHeight - h.clientHeight;
      setProgress(max > 0 ? (h.scrollTop / max) * 100 : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-50 transition-colors ${
        scrolled ? "border-b border-white/10 bg-ink-900/80 backdrop-blur-md" : "bg-transparent"
      }`}
    >
      <div className="container-x flex h-14 items-center justify-between">
        <a href="#top" className="group flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-brand/15 ring-1 ring-brand/40">
            <Activity size={15} className="text-brand-light" />
          </span>
          <span className="font-mono text-sm font-medium tracking-tight text-slate-100">
            ClaimsRAG<span className="text-brand-light">//</span>Pro
          </span>
        </a>

        <nav className="hidden items-center gap-1 sm:flex">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="rounded-md px-3 py-1.5 font-mono text-xs text-slate-400 transition hover:bg-white/5 hover:text-slate-100"
            >
              {l.label}
            </a>
          ))}
        </nav>

        <a
          href="https://github.com/HarshMehta9000/ClaimsRAG-HM"
          target="_blank"
          rel="noreferrer"
          className="btn-ghost px-3 py-1.5 text-xs"
        >
          <Github size={14} /> Repo
        </a>
      </div>
      <div className="h-px w-full bg-transparent">
        <div className="h-px bg-gradient-to-r from-brand via-vector to-graph transition-[width]" style={{ width: `${progress}%` }} />
      </div>
    </header>
  );
}

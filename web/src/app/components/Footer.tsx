import { Github, Activity } from "lucide-react";

export default function Footer() {
  return (
    <footer className="border-t border-white/10 py-10">
      <div className="container-x flex flex-col items-center justify-between gap-4 sm:flex-row">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-brand/15 ring-1 ring-brand/40">
            <Activity size={14} className="text-brand-light" />
          </span>
          <div className="font-mono text-xs text-slate-400">
            ClaimsRAG<span className="text-brand-light">//</span>Pro · an interactive simulation
          </div>
        </div>
        <p className="text-center font-mono text-[11px] text-slate-500">
          Built on the real dataset · agentic routing · GraphRAG · self-reflective fallback
        </p>
        <a
          href="https://github.com/HarshMehta9000/ClaimsRAG-HM"
          target="_blank"
          rel="noreferrer"
          className="btn-ghost px-3 py-1.5 text-xs"
        >
          <Github size={14} /> HarshMehta9000/ClaimsRAG-HM
        </a>
      </div>
    </footer>
  );
}

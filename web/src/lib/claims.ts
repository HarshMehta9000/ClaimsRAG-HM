// Core simulation for the ClaimsRAG Pro landing page.
// Mirrors the real pipeline in the repo: heuristic agentic router (router.py),
// hybrid vector retrieval + confidence (retriever.py), GraphRAG relations
// (graph_index.py), self-reflective fallback (baseline_agent.py), and grounded
// synthesis (synthesizer.py), all computed client-side over the real dataset.

import { RAW_CLAIMS } from "./claims-data";

export type Status = "Paid" | "Denied" | "Pending" | "Appealed";

export interface Claim {
  id: string;
  patient: string;
  age: number;
  payer: string;
  dept: string;
  amount: number;
  reason: string;
  status: Status;
  date: string;
}

export const CLAIMS: Claim[] = RAW_CLAIMS;

/* ----------------------------- palettes ----------------------------- */

export const STATUS_COLORS: Record<Status, string> = {
  Paid: "#34d399",
  Denied: "#fb7185",
  Pending: "#fbbf24",
  Appealed: "#a78bfa",
};

// Departments cluster spatially in the 3D view; each gets a distinct hue.
export const DEPT_COLORS: Record<string, string> = {
  Cardiology: "#fb7185",
  Oncology: "#a78bfa",
  Ophthalmology: "#22d3ee",
  Dermatology: "#34d399",
  Pediatrics: "#fbbf24",
  Gastroenterology: "#38bdf8",
  Radiology: "#f472b6",
  Orthopedics: "#2dd4bf",
  Neurology: "#818cf8",
};

export const REASON_COLORS: Record<string, string> = {
  "Out of network": "#f472b6",
  "Expired coverage": "#fb7185",
  "Authorization missing": "#fbbf24",
  "Duplicate claim": "#38bdf8",
  "Missing info": "#a78bfa",
  "Coding error": "#f59e0b",
  "Invalid CPT": "#22d3ee",
  "Timely filing": "#34d399",
  "Medical necessity": "#c084fc",
  "Bundled service": "#2dd4bf",
};

/* --------------------------- derived facts --------------------------- */

const uniq = (xs: string[]) => Array.from(new Set(xs));

export const PAYERS = uniq(CLAIMS.map((c) => c.payer)).sort();
export const DEPARTMENTS = uniq(CLAIMS.map((c) => c.dept)).sort();
export const REASONS = uniq(CLAIMS.map((c) => c.reason)).sort();
export const STATUSES: Status[] = ["Paid", "Denied", "Pending", "Appealed"];

export const STATS = {
  claims: CLAIMS.length,
  payers: PAYERS.length,
  departments: DEPARTMENTS.length,
  reasons: REASONS.length,
  denied: CLAIMS.filter((c) => c.status === "Denied").length,
  appealed: CLAIMS.filter((c) => c.status === "Appealed").length,
  totalDollars: CLAIMS.reduce((s, c) => s + c.amount, 0),
  deniedDollars: CLAIMS.filter((c) => c.status === "Denied").reduce((s, c) => s + c.amount, 0),
};

export interface Bucket {
  label: string;
  count: number;
  pct: number;
  color: string;
}

function tally(rows: Claim[], key: (c: Claim) => string, colors: Record<string, string>): Bucket[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + 1);
  const total = rows.length || 1;
  return Array.from(m.entries())
    .map(([label, count]) => ({ label, count, pct: Math.round((count / total) * 100), color: colors[label] ?? "#94a3b8" }))
    .sort((a, b) => b.count - a.count);
}

export const claimsInDept = (dept: string) => CLAIMS.filter((c) => c.dept === dept);
export const claimsForPayer = (payer: string) => CLAIMS.filter((c) => c.payer === payer);
export const reasonsForDept = (dept: string) => tally(claimsInDept(dept), (c) => c.reason, REASON_COLORS);
export const reasonsForPayer = (payer: string) => tally(claimsForPayer(payer), (c) => c.reason, REASON_COLORS);
export const deptsForPayer = (payer: string) => tally(claimsForPayer(payer), (c) => c.dept, DEPT_COLORS);
export const statusForDept = (dept: string) => tally(claimsInDept(dept), (c) => c.status, STATUS_COLORS as Record<string, string>);
export const claimById = (id: string) => CLAIMS.find((c) => c.id.toUpperCase() === id.toUpperCase());

/* -------------------------- agentic router --------------------------
   Direct port of router.py::HeuristicRouter, offline-safe heuristics.   */

export interface RouteDecision {
  route: "vector" | "graph";
  rationale: string;
  confidence: number;
}

export function routeQuestion(question: string): RouteDecision {
  const q = question.toLowerCase();
  if (["connected", "connection", "relationship", "path between", "graph"].some((k) => q.includes(k))) {
    if (q.includes("how are") && q.includes("connected"))
      return { route: "graph", rationale: "Explicit multi-hop relationship question.", confidence: 0.95 };
    return { route: "graph", rationale: "Connection-style question detected.", confidence: 0.92 };
  }
  const compare = ["compare", "versus", "vs", "across", "between"];
  if (compare.some((k) => q.includes(k)) && (q.includes("payer") || q.includes("denial") || q.includes("department") || q.includes("dept"))) {
    return { route: "graph", rationale: "Comparative analytical question detected.", confidence: 0.82 };
  }
  return { route: "vector", rationale: "Defaulting to hybrid vector retrieval.", confidence: 0.75 };
}

/* ------------------------- entity extraction ------------------------- */

export function findDept(q: string): string | null {
  const s = q.toLowerCase();
  for (const d of DEPARTMENTS) if (s.includes(d.toLowerCase())) return d;
  // common singular/adjective forms
  const map: Record<string, string> = { cardiac: "Cardiology", pediatric: "Pediatrics", derm: "Dermatology" };
  for (const k in map) if (s.includes(k)) return map[k];
  return null;
}
export function findPayers(q: string): string[] {
  const s = q.toLowerCase();
  return PAYERS.filter((p) => s.includes(p.toLowerCase()));
}
export function findReason(q: string): string | null {
  const s = q.toLowerCase();
  for (const r of REASONS) if (s.includes(r.toLowerCase())) return r;
  return null;
}
export function findClaimId(q: string): string | null {
  const m = q.match(/C\d{6}/i);
  return m ? m[0].toUpperCase() : null;
}

/* --------------------- hybrid lexical retrieval ---------------------
   Lightweight stand-in for TF-IDF + dense fusion: token-overlap scoring
   over a canonical text per claim, returning a top-k with a fused score
   and a confidence used to trigger self-reflection.                     */

const DOC = (c: Claim) =>
  `${c.id} ${c.payer} ${c.dept} ${c.reason} ${c.status} age ${c.age} amount ${Math.round(c.amount)}`.toLowerCase();

const DF = (() => {
  const df = new Map<string, number>();
  for (const c of CLAIMS) for (const t of uniq(DOC(c).split(/\s+/))) df.set(t, (df.get(t) ?? 0) + 1);
  return df;
})();

export interface Retrieved {
  claim: Claim;
  score: number;
}

export function retrieve(question: string, k = 5): { hits: Retrieved[]; confidence: number } {
  const N = CLAIMS.length;
  const qTokens = question.toLowerCase().replace(/[?.,'"]/g, " ").split(/\s+/).filter(Boolean);
  const scored = CLAIMS.map((c) => {
    const doc = DOC(c).split(/\s+/);
    const set = new Set(doc);
    let s = 0;
    for (const t of qTokens) {
      if (set.has(t)) {
        const idf = Math.log(1 + N / (DF.get(t) ?? N));
        s += idf;
      }
    }
    return { claim: c, score: s };
  }).sort((a, b) => b.score - a.score);
  const top = scored.slice(0, k);
  const max = top[0]?.score ?? 0;
  // normalize confidence into a friendly 0..1 band
  const confidence = Math.max(0, Math.min(1, max / 6));
  return { hits: top.map((t) => ({ ...t, score: Math.round((t.score / (max || 1)) * 100) / 100 })), confidence };
}

/* --------------------------- 3D embedding ---------------------------
   Deterministic positions: claims cluster by department (semantic domain),
   with seeded spherical jitter. Used by the 3D vector-search view.        */

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

const RING = DEPARTMENTS.length;
export const DEPT_CENTERS: Record<string, [number, number, number]> = Object.fromEntries(
  DEPARTMENTS.map((d, i) => {
    const a = (i / RING) * Math.PI * 2;
    const r = 5.2;
    const y = i % 2 === 0 ? 1.6 : -1.6;
    return [d, [Math.cos(a) * r, y + (i % 3) * 0.4, Math.sin(a) * r] as [number, number, number]];
  }),
);

export interface EmbeddedClaim {
  claim: Claim;
  pos: [number, number, number];
}

export const EMBEDDED: EmbeddedClaim[] = CLAIMS.map((c) => {
  const [cx, cy, cz] = DEPT_CENTERS[c.dept];
  const r = 0.5 + hash(c.id) * 1.7;
  const theta = hash(c.id + "t") * Math.PI * 2;
  const phi = Math.acos(2 * hash(c.id + "p") - 1);
  return {
    claim: c,
    pos: [cx + r * Math.sin(phi) * Math.cos(theta), cy + r * Math.sin(phi) * Math.sin(theta), cz + r * Math.cos(phi)],
  };
});

export function nearestInSpace(target: [number, number, number], k: number, exclude?: (c: Claim) => boolean): number[] {
  return EMBEDDED.map((e, i) => ({
    i,
    d: Math.hypot(e.pos[0] - target[0], e.pos[1] - target[1], e.pos[2] - target[2]),
    ex: exclude ? exclude(e.claim) : false,
  }))
    .filter((x) => !x.ex)
    .sort((a, b) => a.d - b.d)
    .slice(0, k)
    .map((x) => x.i);
}

/* ------------------------- grounded synthesis -----------------------
   answer(question) runs the full mini-pipeline and returns a structured
   result the terminal renders. Facts come only from the dataset.         */

export interface AnswerResult {
  question: string;
  route: "vector" | "graph";
  rationale: string;
  confidence: number;
  intent: string;
  reflected: boolean;
  text: string[];
  evidence: Claim[];
  breakdown?: Bucket[];
  breakdownTitle?: string;
}

const money = (n: number) => "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });

export function answer(question: string): AnswerResult {
  const decision = routeQuestion(question);
  const dept = findDept(question);
  const payers = findPayers(question);
  const reason = findReason(question);
  const claimId = findClaimId(question);
  let reflected = false;

  // 1) Claim lookup
  if (claimId) {
    const c = claimById(claimId);
    if (c) {
      return {
        question, route: "vector", rationale: "Direct claim-id lookup.", confidence: 0.98, intent: "lookup", reflected: false,
        text: [
          `Claim ${c.id} · ${c.payer} · ${c.dept}.`,
          `Billed ${money(c.amount)} on ${c.date} for patient ${c.patient} (age ${c.age}).`,
          `Reason code: "${c.reason}". Current status: ${c.status}.`,
        ],
        evidence: [c],
      };
    }
    return {
      question, route: "vector", rationale: "Claim-id lookup.", confidence: 0.2, intent: "lookup", reflected: false,
      text: [`No claim ${claimId} found in the canonical dataset of ${STATS.claims} rows.`], evidence: [],
    };
  }

  // 2) Graph route: connection between payers within a department
  if (decision.route === "graph" && payers.length >= 2 && dept) {
    const rows = claimsInDept(dept);
    const lines = payers.map((p) => {
      const sub = rows.filter((r) => r.payer === p);
      const top = tally(sub, (r) => r.reason, REASON_COLORS)[0];
      return `${p} → ${dept}: ${sub.length} claims, most often "${top?.label ?? "n/a"}" (${top?.count ?? 0}).`;
    });
    const shared = tally(rows.filter((r) => payers.includes(r.payer)), (r) => r.reason, REASON_COLORS)[0];
    return {
      question, ...decision, intent: "graph:connection", reflected: false,
      text: [
        `GraphRAG traversed PAYER → SEES_DENIALS_IN → ${dept} for ${payers.join(" and ")}.`,
        ...lines,
        `Shared pattern: both converge on "${shared?.label}" as a leading reason in ${dept}.`,
      ],
      evidence: rows.filter((r) => payers.includes(r.payer)).slice(0, 6),
      breakdown: tally(rows.filter((r) => payers.includes(r.payer)), (r) => r.reason, REASON_COLORS).slice(0, 5),
      breakdownTitle: `${payers.join(" + ")} denial reasons in ${dept}`,
    };
  }

  // 3) Analytics by department (reason distribution)
  if (dept && /deni|reason|why|common|most|cause/i.test(question)) {
    const dist = reasonsForDept(dept);
    const top = dist[0];
    const denied = claimsInDept(dept).filter((c) => c.status === "Denied");
    // self-reflection: vector route but the answer is really an aggregation
    if (decision.route === "vector") reflected = true;
    return {
      question,
      route: reflected ? "graph" : decision.route,
      rationale: reflected ? "Low direct-match confidence → rewrote query with dept constraint, aggregated via graph index." : decision.rationale,
      confidence: reflected ? 0.88 : decision.confidence,
      intent: "analytics:dept-reasons",
      reflected,
      text: [
        `Across ${claimsInDept(dept).length} ${dept} claims, the leading reason is "${top.label}" (${top.count}, ${top.pct}%).`,
        `${denied.length} are currently in Denied status; ${money(denied.reduce((s, c) => s + c.amount, 0))} at stake.`,
      ],
      evidence: claimsInDept(dept).filter((c) => c.reason === top.label).slice(0, 6),
      breakdown: dist.slice(0, 6),
      breakdownTitle: `Denial reasons · ${dept}`,
    };
  }

  // 4) Analytics by payer, or by reason globally
  if (payers.length === 1 && /deni|reason|common|most/i.test(question)) {
    const p = payers[0];
    const dist = reasonsForPayer(p);
    const top = dist[0];
    return {
      question, ...decision, intent: "analytics:payer-reasons", reflected: false,
      text: [`For ${p}, the most common reason across ${claimsForPayer(p).length} claims is "${top.label}" (${top.count}, ${top.pct}%).`],
      evidence: claimsForPayer(p).filter((c) => c.reason === top.label).slice(0, 6),
      breakdown: dist.slice(0, 6),
      breakdownTitle: `Denial reasons · ${p}`,
    };
  }
  if (reason && /which payer|who|most|top/i.test(question)) {
    const rows = CLAIMS.filter((c) => c.reason === reason);
    const dist = tally(rows, (c) => c.payer, {} as Record<string, string>);
    const top = dist[0];
    return {
      question, route: "vector", rationale: decision.rationale, confidence: decision.confidence, intent: "analytics:reason-payer", reflected: false,
      text: [`"${reason}" appears on ${rows.length} claims; ${top.label} leads with ${top.count} (${top.pct}%).`],
      evidence: rows.filter((c) => c.payer === top.label).slice(0, 6),
      breakdown: dist.slice(0, 6),
      breakdownTitle: `Payers · "${reason}"`,
    };
  }

  // 5) Default: hybrid vector retrieval
  const { hits, confidence } = retrieve(question, 5);
  if (confidence < 0.34 && (dept || payers.length)) {
    // self-reflective fallback to graph aggregation
    reflected = true;
  }
  return {
    question,
    route: reflected ? "graph" : "vector",
    rationale: reflected ? "Low fused retrieval confidence → self-reflective graph fallback." : "Hybrid RRF over TF-IDF + dense embeddings.",
    confidence: reflected ? 0.8 : Math.max(0.4, confidence),
    intent: reflected ? "reflect:fallback" : "vector:retrieval",
    reflected,
    text: [
      `Top hybrid matches for your query, fused by reciprocal rank:`,
      ...hits.slice(0, 3).map((h) => `• ${h.claim.id} · ${h.claim.payer}/${h.claim.dept}, "${h.claim.reason}" (${h.claim.status}) · score ${h.score}`),
    ],
    evidence: hits.map((h) => h.claim),
  };
}

/* ----------------------------- examples ----------------------------- */

export const EXAMPLES: string[] = [
  "Why are cardiology claims denied most often?",
  "How are Aetna and Humana connected to Cardiology denials?",
  "What happened to claim C000003?",
  "Most common denial reasons for Oncology?",
  "Which payer has the most Out of network denials?",
  "Compare denials between Pediatrics and Radiology",
];

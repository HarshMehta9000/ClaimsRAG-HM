# AGENTS.md — Repo → Interactive Landing Page Playbook

Read this first. It is a repo-agnostic playbook for turning any code repo into a
recruiter-grade, interview-worthy, interactive landing page, plus the specifics of
this build. It encodes what worked and the exact traps that cost time so the next
agent skips them.

Style rule for everything you produce here (site copy, README, commits): **no em
dashes and no en dashes.** Use commas, colons, semicolons, periods, or a middot
(`·`). Em dashes read as an AI tell and hurt the "human, hireable" impression.

---

## 0. This build at a glance

- Live: https://claimsrag-pro.vercel.app
- Source: `web/` (Next.js 14 app router, TypeScript, Tailwind, framer-motion, three.js + @react-three/fiber + drei, lucide-react). Dark, single-look "ops terminal" design.
- Data: the **real** dataset is embedded client-side (`src/lib/claims-data.ts`, parsed from `data/denials.csv`). Every number is recomputed live; nothing is invented and there is no backend or API key.
- Simulation lib: `src/lib/claims.ts` mirrors the Python pipeline (router.py heuristics, hybrid retrieve + confidence, GraphRAG relations, self-reflective fallback, grounded synthesis).
- Interactive elements: live pipeline, 3D vector search, GraphRAG explorer, claims terminal, self-running analytics explorer (cross-filter + human-in-the-loop), security/governance (PII redaction, guardrails, evals, VPN-gated data safety), and a global "system online" live layer (`LiveLayer.tsx`).

Run locally: `cd web && npm i && npm run build && npx next start -p 3210 -H 0.0.0.0`.
Typecheck (cheap gate): `npx tsc --noEmit`.

---

## 1. The efficient path (do this in order)

Most of the wall-clock cost in the first build was NOT the app. It was auth
discovered late, a token-heavy deploy dead-end, and media friction. Front-load these.

### Phase A — Pre-flight (5 min, saves hours)
1. **Probe the environment**: `node -v`; is there a browser (`which chromium google-chrome`)? `which ffmpeg`? `free -h` (RAM + swap), `df -h`. Note other running dev servers (`pgrep -af next`) that compete for RAM.
2. **Verify auth up front, before building the deploy flow**:
   - GitHub: `curl -s -o /dev/null -w "%{http_code}" -H "Authorization: token $TK" https://api.github.com/user`. Embedded tokens in a cloned remote may be **revoked** (this repo's was). Do not assume the clone token can push.
   - Vercel: `vercel whoami --token $TK`. If not authed, get a token or `vercel login` early.
3. **Read the repo for domain truth**: README, ARCHITECTURE, the data file(s), and the core modules. Extract the real entities, schema, distributions, and the pipeline stages. The landing page must be grounded in these, not generic.

### Phase B — Build (the app)
Reuse the skeleton in section 2. Write the simulation lib first (it is the brain),
then the sections. Gate with `tsc --noEmit` after each big component; do a full
`next build` before deploy.

### Phase C — Deploy (see section 3). Ask the user before the first production deploy.

### Phase D — Media (see section 4).

### Phase E — GitHub (see section 5).

---

## 2. Construction skeleton (the reusable architecture)

This is the "floor": at worst, build a new repo's page with this construction.

```
web/
  package.json              # next 14.2, react 18.3, three ^0.160, r3f ^8, drei ^9, framer-motion ^11, lucide, tailwind 3.4
  tailwind.config.ts        # design tokens (see section 6)
  src/app/
    layout.tsx              # fonts (next/font/google), dark class, metadata + OG
    globals.css             # bg, grid, glow, .panel, .eyebrow, .chip, .btn, scrollbar
    page.tsx                # composes sections
    components/
      NavBar, Hero, Overview, <Interactive x4>, Security, Footer, LiveLayer
  src/lib/
    <domain>-data.ts        # real dataset, embedded (parse a CSV string at module load = compact)
    <domain>.ts             # types, palettes, aggregations, router, retrieval, graph, synthesizer, answer()
```

Rules that make it authentic and free-tier deployable:
- **Embed the real data** and compute everything client-side. No server, no keys, no cost. This is also what makes it credible in an interview ("it runs on the actual data").
- Each interactive element is a `"use client"` component with local state driving framer-motion. 3D goes through `next/dynamic(..., { ssr:false })` to avoid SSR/WebGL issues.
- Keep three.js out of the initial bundle (dynamic import) so First Load JS stays ~150 kB.
- One `answer(question)` function powers the terminal, pipeline, and any Q&A, so behavior is consistent everywhere.

The "interactive element" recipe: pick a real behavior from the repo, make it
state-driven, drive it with the real data, and add a small motion budget (enter,
transition, one ambient loop). Give it a clear affordance (buttons, click, type).

---

## 3. Deploy recipe (RAM-safe, cheap, reliable)

Do NOT use the file-inlining deploy tool for a real app. Inlining ~20 source files
as a tool argument cost ~80k tokens round-trip and is fragile. Use the CLI from disk.

1. Auth once: user runs `vercel login`, or provide a token and use `--token`.
2. For a clean project name (the CLI names the project after the folder), stage the
   source in a nicely named folder (exclude `node_modules`, `.next`, logs) and deploy
   from there:
   ```
   cp -r package.json package-lock.json *.config.* tsconfig.json next-env.d.ts vercel.json tailwind.config.ts src  /tmp/<project-name>/
   cd /tmp/<project-name>
   vercel deploy --prod --yes --token $TK --scope <team-id>
   ```
3. The build runs **remotely on Vercel**, so local RAM is never stressed. This matters
   on small instances. Verify with `curl -s -o /dev/null -w "%{http_code}" <url>`.

---

## 4. Media recipe (browser-free, low RAM)

This box has no browser and no ffmpeg, and RAM is tight, so real screen-recording is
not safe here. Generate faithful GIFs and PNGs with a canvas library instead.

- Deps: `@napi-rs/canvas` (prebuilt, no cairo/system deps) + `gifenc` (pure JS, no ffmpeg).
- Register a system font (Source Code Pro / Noto Sans exist under `/usr/share/fonts`).
- Read the real dataset in the generator so the media shows real numbers.
- Encode incrementally (one reused canvas per GIF, `quantize` + `applyPalette` per frame) to keep RAM low. Keep frames ~40 to 80, dimensions ~960 wide. Files land ~1 to 1.5 MB, fine for GitHub.
- Reference generator: `../scratchpad`/media/gen.js pattern (colors match `tailwind.config.ts`).
- If a real browser and headroom exist, prefer Playwright headless against the live
  URL for literal captures; still encode GIFs with gifenc (no ffmpeg needed).

---

## 5. GitHub recipe

- A Python repo root `.gitignore` may contain `*.json`, which silently hides
  `package.json`, `tsconfig.json`, `vercel.json`. Force-add them: `git add -f web/package.json ...`. Verify no `node_modules` staged.
- After pushing with a token in the remote URL, scrub it: `git remote set-url origin https://github.com/<user>/<repo>.git`.
- Tell the user to rotate any token pasted into chat.

---

## 6. Design system (the recruiter/interview bar)

- Dark, single committed look. Two fonts max (a display/sans + a mono). Mono-forward
  data labels sell the "engineering" feel.
- Color discipline: one brand accent, one or two engine accents, and **semantic colors
  pulled from the data** (here: claim status Paid/Denied/Pending/Appealed). Categorical
  palettes for dimensions (department, reason).
- Motion budget: enter animations, smooth transitions, and a few always-on ambient
  loops (a live event ticker, a streaming feed, an auto-advancing pipeline, an
  auto-orbiting 3D scene). "Feels online" comes from constant, low-cost motion, not
  heavy effects. Respect `prefers-reduced-motion`.
- Accessibility + perf: responsive (relative units, flex/grid), keyboard-usable
  terminal, no horizontal body scroll, code-split the heavy 3D.

---

## 7. 3x (repo-agnostic) and 10x (elevate)

**3x = templatize.** Extract this skeleton into a template where only a "domain
adapter" changes: (a) the embedded dataset, (b) the palette, (c) the copy, (d) the
list of interactive elements mapped to the repo's real behaviors. Front-load auth and
env probes. Bake in the defaults (no em dashes, dark system, live layer, browser-free
media). A new repo then becomes a few hours, not a session.

**10x = go deeper and different per repo:**
- Run the repo's real logic in the browser: WASM/Pyodide for a Python repo, or call a
  tiny serverless function, so the demo executes actual code, not a simulation.
- Content as data: MDX or a config that generates sections, so copy and order are editable without touching components.
- Real capture pipeline (headless browser on a capable host) plus an auto-generated OG
  image and a social preview.
- A guided, scroll-driven tour; deep links to each element; an evals/quality panel that
  runs live; a "how it works" that reads from the repo's own docs.
- Ship an updated `AGENTS.md` so the next model extends it in minutes.

---

## 8. Do / Don't (hard-won)

DO: verify auth first; embed real data; gate with `tsc`; build then `next start`
locally to preview; deploy remotely (CLI from disk); generate media browser-free;
communicate the critical path and blockers early and plainly.

DON'T: use em/en dashes; inline a whole app into a deploy tool call; run a headless
browser on a tiny instance without checking RAM and competing processes; assume an
embedded clone token can push; leave tokens in a remote URL; over-explore visibly when
the user wants momentum.

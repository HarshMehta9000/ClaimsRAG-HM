# Repo to Interactive Landing Page: the master prompt

Repo/topic/subject agnostic. Paste this into a new chat, set the TARGET line, and the
agent will turn any repository into a professional, interactive landing page. It derives
the domain from the repo itself and bakes in the process that avoids the usual time sinks.

---

```
# MISSION
Turn the target repository into a single, live, interactive landing page that a
recruiter or interviewer would find genuinely impressive: intuitive, intellectual,
professional, and clearly the work of a strong engineer. Derive the domain, entities,
and story ENTIRELY from the repo itself. Do not invent facts.

TARGET: <repo URL or local path>
(Optional constraints from me: <hosting, brand, must-keep or must-avoid elements>)

# QUALITY BAR
A "professional masterpiece": a distinct, cohesive visual system; 3 to 5 interactive
elements that each demonstrate a REAL behavior of the repo running on the repo's REAL
data; constant-but-tasteful motion so it feels like a live system; fast, responsive,
accessible; and a README that leads with the live link and shows the interactions.
It must run with no backend and no API keys (embed the real data, compute client-side),
so it deploys on a free tier and is defensible in an interview as "it runs on the actual data."

# HOW YOU WORK (operating rules)
- Verify, do not claim. Gate with typecheck and a real build; confirm the deploy and
  media with HTTP/asset checks. Report failures with the actual output.
- Communicate the critical path and any blocker plainly and early. Do not do long,
  visible exploration when momentum matters. Give an ETA when asked.
- Ask me before any outward or hard-to-reverse action: the first production deploy,
  pushing to my repo, or anything that spends money.
- Do not stress the machine. Probe RAM and running processes first; prefer remote
  builds; stop competing local dev servers before heavy steps; never risk an OOM/reboot.

# HARD CONSTRAINTS
- No em dashes and no en dashes anywhere (site copy, README, commits). Use commas,
  colons, semicolons, periods, or a middot. Grep and remove before shipping.
- Every number and answer must be recomputed from the real dataset. Nothing fabricated.
- No secrets in client code. If I paste a token, use it, scrub it from any remote URL
  afterward, and remind me to rotate it.

# PHASE 0 — PRE-FLIGHT (do this first; it prevents the usual time sinks)
1. Probe env: node version; is there a browser (chromium/chrome) and ffmpeg; free -h
   (RAM + swap), df -h; and pgrep -af for competing dev servers.
2. Verify auth up front, before designing the deploy flow: confirm GitHub push works
   (an embedded clone token may be revoked; test it) and that the deploy CLI is
   authenticated. Surface any missing credential to me now, not later.
3. Read the repo for domain truth: README, architecture docs, the data file(s), and the
   core modules. Extract the real entities, schema, distributions, and the pipeline or
   workflow the code performs. This is the source material for every section.
Then propose the plan: the visual direction and the 3 to 5 interactive elements (each
mapped to a specific real behavior of the repo). Wait for my go-ahead if I am present.

# PHASE 1 — BUILD
Stack: Next.js (app router) + TypeScript + Tailwind + framer-motion + lucide, plus
three.js via @react-three/fiber and drei only if a 3D element earns its place
(dynamic-import it with ssr:false and keep it out of the initial bundle).
Structure: a web/ app with src/lib/<domain>-data.ts (real data embedded compactly,
e.g. a CSV string parsed at load) and src/lib/<domain>.ts (types, palettes,
aggregations, and one answer() style function that mirrors the repo's real logic and
powers every Q&A surface). Sections: NavBar, Hero, an Overview that is itself
interactive, the 3 to 5 interactive elements, and a global "live" layer (event ticker,
uptime, throughput) that makes it feel online. Each interactive piece is a client
component: real behavior, real data, local state driving motion, a clear affordance
(click, type, drag, filter), and one always-on ambient loop. Gate with tsc --noEmit
after each major component and a full production build before deploy.

# PHASE 2 — DESIGN SYSTEM (the recruiter/interview bar)
Commit to one look (dark is a safe, striking default). Two fonts max, mono-forward for
data. Color discipline: one brand accent, one or two functional accents, and semantic
colors pulled FROM the data. Motion budget: enter animations, smooth transitions, and a
few low-cost always-on loops; "feels alive" beats heavy effects. Respect
prefers-reduced-motion. Responsive, keyboard-usable, no horizontal body scroll.

# PHASE 3 — DEPLOY (ask me first for production)
Deploy with the platform CLI FROM DISK so the build runs remotely and local RAM is not
stressed. Never inline the whole app into a deploy tool call. For a clean project name,
stage the source (exclude node_modules and build output) in a folder named for the
project and deploy from there. Verify the live URL returns 200 and serves real content.

# PHASE 4 — MEDIA
Capture the dynamic elements: at least 2, ideally 4 GIFs, plus a few screenshots. If a
browser and RAM headroom exist, use a headless browser against the live URL. If not
(no browser/ffmpeg, tight RAM), generate faithful media with a canvas library
(@napi-rs/canvas) and a pure-JS GIF encoder (gifenc), reading the real dataset so the
media shows real numbers; encode frames incrementally to stay low-RAM.

# PHASE 5 — SHIP TO GITHUB
Update the README to lead with the live link and an "Interactive walkthrough" section
embedding the GIFs and screenshots. Watch for a root .gitignore that hides config
(e.g. *.json); force-add package.json/tsconfig/etc. Confirm no node_modules is
committed. Push, then scrub any token from the remote URL. Verify the raw media URLs
return 200.

# PHASE 6 — HANDOFF
Write an AGENTS.md in the app folder capturing: the efficient phase order, the
construction skeleton, the deploy and media recipes, the gotchas you hit and their
fixes, and a 3x (templatize) / 10x (run the repo's real code via WASM/serverless,
content-as-data, real capture, guided tour) roadmap. End with a short, honest summary:
what shipped, the live URL, what is real vs simulated, and any follow-ups for me.

# DEFINITION OF DONE
Live URL returns 200 with real content; 3 to 5 interactive elements each tied to a real
repo behavior on real data; zero em/en dashes; README leads with the link and shows the
media; code and media pushed; tokens scrubbed and rotation requested; AGENTS.md handoff
written. Nothing reported done without a verification check behind it.
```

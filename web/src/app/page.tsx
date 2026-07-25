import NavBar from "./components/NavBar";
import Hero from "./components/Hero";
import Overview from "./components/Overview";
import ClaimsPipeline from "./components/ClaimsPipeline";
import VectorSearch from "./components/VectorSearch";
import GraphExplorer from "./components/GraphExplorer";
import ClaimsTerminal from "./components/ClaimsTerminal";
import Security from "./components/Security";
import Footer from "./components/Footer";
import LiveLayer from "./components/LiveLayer";
import { Workflow } from "lucide-react";

export default function Page() {
  return (
    <>
      <NavBar />
      <main>
        <Hero />
        <Overview />

        <section id="pipeline" className="container-x py-16 sm:py-20">
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
            <div>
              <div className="eyebrow mb-3"><Workflow size={13} /> the pipeline</div>
              <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                From a raw CSV to a grounded answer
              </h2>
              <p className="mt-4 text-slate-300">
                Watch one question travel the whole system: a new file is ingested and validated,
                de-duplicated, then routed. Hybrid retrieval runs first, and when its confidence is
                low, the agent reflects, rewrites the query, and falls back to the graph before
                synthesizing an answer that cites only real rows.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm text-slate-400">
                <li className="flex gap-2.5"><span className="mt-0.5 font-mono text-brand-light">01</span> Continuous ingestion rebuilds both indexes on every new file.</li>
                <li className="flex gap-2.5"><span className="mt-0.5 font-mono text-vector">02</span> The agentic router chooses vector or graph per question.</li>
                <li className="flex gap-2.5"><span className="mt-0.5 font-mono text-pending">03</span> Self-reflection catches weak retrievals instead of hallucinating.</li>
                <li className="flex gap-2.5"><span className="mt-0.5 font-mono text-graph">04</span> Answers are deterministic and grounded in evidence.</li>
              </ul>
            </div>
            <ClaimsPipeline />
          </div>
        </section>

        <VectorSearch />
        <GraphExplorer />
        <ClaimsTerminal />
        <Security />
      </main>
      <Footer />
      <LiveLayer />
    </>
  );
}

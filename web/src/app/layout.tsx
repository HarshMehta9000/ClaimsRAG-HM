import type { Metadata } from "next";
import { Space_Grotesk, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const sans = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://claimsrag.vercel.app"),
  title: "ClaimsRAG Pro · agentic RAG over healthcare denials",
  description:
    "An interactive walkthrough of ClaimsRAG Pro: agentic routing between hybrid vector retrieval and a GraphRAG knowledge graph, self-reflective fallback, and grounded answers over healthcare claim denials. Explore the live pipeline, a 3D denial-embedding space, the payer graph, and a claims terminal.",
  openGraph: {
    title: "ClaimsRAG Pro · agentic RAG over healthcare denials",
    description:
      "Live pipeline, 3D vector search, GraphRAG explorer, and a claims terminal. An interactive simulation of the ClaimsRAG Pro retrieval system.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`dark ${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}

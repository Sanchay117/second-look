import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Gloock, IBM_Plex_Mono, Source_Serif_4 } from "next/font/google";
import { NavLinks } from "@/components/NavLinks";
import { Rosette } from "@/components/Rosette";
import { networkLabel, repoUrl } from "@/lib/env";
import { MARK_SEED } from "@/lib/mark";
import "./globals.css";

const display = Gloock({ weight: "400", subsets: ["latin"], variable: "--font-gloock", display: "swap" });
const serif = Source_Serif_4({ subsets: ["latin"], axes: ["opsz"], variable: "--font-serif", display: "swap" });
const mono = IBM_Plex_Mono({ weight: ["400", "500"], subsets: ["latin"], variable: "--font-plex-mono", display: "swap" });

const description =
  "A payee book that refuses look-alike addresses, for people who pay in stablecoins and the AI agents that pay for them. Live on QDay's Aevum testnet.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000"),
  title: { default: "Second Look", template: "%s · Second Look" },
  description,
  openGraph: { title: "Second Look", description, type: "website" },
  twitter: { card: "summary_large_image", title: "Second Look", description },
};

export const viewport: Viewport = {
  themeColor: "#ecebe0",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${serif.variable} ${mono.variable}`}>
      <body>
        <header className="top">
          <div className="wrap top-inner">
            <Link href="/" className="brand" aria-label="Second Look, home">
              <Rosette address={MARK_SEED} size={30} ink="plate" />
              <span>Second Look</span>
            </Link>
            <nav className="nav" aria-label="Main">
              <NavLinks repoUrl={repoUrl} />
              <span className="net hide-sm">
                <span className="net-dot" aria-hidden="true" />
                {networkLabel}
              </span>
            </nav>
          </div>
        </header>
        <main>{children}</main>
        <footer className="foot">
          <div className="wrap foot-grid">
            <div>
              <p>
                <strong>Second Look</strong> is a payee book on QDay&apos;s Aevum testnet. Test tokens only: nothing on this site is real
                money.
              </p>
              <p>
                MIT licensed.{" "}
                <a href={repoUrl} target="_blank" rel="noreferrer">
                  Code on GitHub
                </a>
                . Based on the Aevum Starter Kit (MIT, PQA Labs).
              </p>
            </div>
            <div>
              <p>
                The idea comes from Laban Heath&apos;s <em>Infallible Counterfeit Detector at Sight</em> (Boston, June 1864): genuine
                engravings to hold a suspect note against. Every rosette here is drawn by machine from an address&apos;s full hash, so a
                look-alike never gets the same one.
              </p>
            </div>
            <div>
              <p>
                Loss figures:{" "}
                <a href="https://www.usenix.org/conference/usenixsecurity25/presentation/tsuchiya" target="_blank" rel="noreferrer">
                  Tsuchiya, Dong, Soska and Christin, USENIX Security 2025
                </a>
                . Kemi is a sample payee for the demo, not a real person.
              </p>
              <p>Type: Gloock, Source Serif 4 and IBM Plex Mono, under the SIL Open Font License.</p>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}

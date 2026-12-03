import { notFound } from "next/navigation";
import { makeLookAlike, shortAddress } from "@aevum-kit/aevum";
import { AddressText } from "@/components/AddressText";
import { Rosette } from "@/components/Rosette";
import { Stamp } from "@/components/Stamp";
import { KEMI } from "@/lib/env";

/**
 * The link preview (src/app/opengraph-image.png), composed from the site's own cards. Dev only.
 * To redraw it, run `pnpm dev`, then from web/:
 *   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars \
 *     --window-size=1200,630 --force-device-scale-factor=1 --virtual-time-budget=8000 \
 *     --screenshot=src/app/opengraph-image.png http://localhost:3461/og-card
 */
export default function OgCard() {
  if (process.env.NODE_ENV === "production") notFound();
  const kemi = KEMI ?? "0xE4bdd5349cc07b8d464b99C141ffA1A9f992B722";
  const look = makeLookAlike(kemi as `0x${string}`);

  return (
    <div className="og">
      <style>{CSS}</style>
      <div className="og-left">
        <p className="label og-label">A payee book on QDay&apos;s Aevum testnet</p>
        <h1 className="display og-word">
          Second <em>Look</em>
        </h1>
        <p className="og-lede">Refuses look-alike addresses, for people who pay in stablecoins and the AI agents that pay for them.</p>
        <p className="og-foot">
          <span className="net-dot" aria-hidden="true" />
          Live on Aevum testnet · try it with no wallet
        </p>
      </div>
      <div className="og-right">
        <article className="cert specimen og-cert">
          <Rosette address={kemi} size={112} ink="back" />
          <div>
            <span className="label">Genuine · in your book</span>
            <p className="cert-name og-name">Kemi</p>
            <p className="specimen-short og-short">{shortAddress(kemi)}</p>
            <AddressText address={kemi} />
          </div>
        </article>
        <article className="cert specimen specimen-forged og-cert">
          <Rosette address={look} size={112} ink="plate" />
          <div>
            <span className="label">From your history</span>
            <p className="cert-name og-name">Kemi?</p>
            <p className="specimen-short og-short">{shortAddress(look)}</p>
            <AddressText address={look} against={kemi} />
          </div>
          <Stamp strike={false} />
        </article>
      </div>
    </div>
  );
}

const CSS = `
nextjs-portal { display: none !important; }
.og {
  position: fixed; inset: 0; z-index: 1000; width: 1200px; height: 630px; overflow: hidden;
  display: grid; grid-template-columns: 540px 1fr; gap: 44px; align-items: center;
  padding: 0 56px 0 64px;
  background-color: var(--rag); background-image: url("/paper.svg"); background-size: 360px 360px;
}
.og::before {
  content: ""; position: absolute; inset: 18px; border: 1px solid var(--rule-strong);
  box-shadow: inset 0 0 0 5px var(--rag), inset 0 0 0 6px var(--rule); pointer-events: none;
}
.og-label { font-size: 15px; margin: 0; }
.og-word { font-size: 92px; margin: 18px 0 26px; white-space: nowrap; }
.og-word em { font-style: normal; color: var(--plate); }
.og-lede { font-size: 29px; line-height: 1.35; margin: 0 0 34px; max-width: 520px; }
.og-foot {
  display: flex; align-items: center; gap: 10px; margin: 0;
  font-family: var(--font-data); font-size: 17px; color: var(--intaglio-soft);
  border-top: 1px solid var(--rule); padding-top: 16px;
}
.og-right { display: grid; gap: 22px; }
.og-cert { padding: 22px 24px 20px; gap: 22px; }
.og-name { font-size: 46px; margin-top: 6px; }
.og-short { font-size: 25px; margin: 4px 0 8px; }
.og-cert .addr { font-size: 14px; line-height: 1.55; }
.og-cert .label { font-size: 13px; }
.og .specimen-forged .stamp { width: 156px; right: 3%; top: 10%; }
.og .stamp svg g { filter: none; }
`;

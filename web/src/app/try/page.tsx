import type { Metadata } from "next";
import { shortAddress } from "@aevum-kit/aevum";
import { addressUrl, BOOK, KEMI, networkLabel } from "@/lib/env";
import { TryDesk } from "./TryDesk";

export const metadata: Metadata = {
  title: "Try it",
  description:
    "Save a payee, watch a scammer plant a look-alike in your history, and see the contract refuse it. Then give an AI agent a capped key. No wallet needed.",
};

export default function TryPage() {
  const contractUrl = BOOK ? addressUrl(BOOK) : undefined;
  return (
    <div className="wrap">
      <section className="try-head">
        <p className="label">Try it · no wallet needed · {networkLabel}</p>
        <h1 className="h1">See it refuse a forgery</h1>
        <p className="lede">
          Seven short steps, about four minutes. Each one is a real transaction on Aevum testnet, with a link so you can check it.
        </p>
        {BOOK ? (
          <p className="source">
            Contract{" "}
            {contractUrl ? (
              <a href={contractUrl} target="_blank" rel="noreferrer" className="mono">
                {shortAddress(BOOK)} ↗
              </a>
            ) : (
              <code>{BOOK}</code>
            )}
          </p>
        ) : null}
      </section>
      {BOOK && KEMI ? (
        <TryDesk book={BOOK} kemi={KEMI} />
      ) : (
        <p className="result result-error" role="alert">
          Second Look isn&apos;t deployed on this network yet, so there&apos;s nothing to try. Come back soon.
        </p>
      )}
    </div>
  );
}

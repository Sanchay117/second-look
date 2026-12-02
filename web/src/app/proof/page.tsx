import type { Metadata } from "next";
import Link from "next/link";
import { shortAddress } from "@aevum-kit/aevum";
import { AddressText } from "@/components/AddressText";
import { Rosette } from "@/components/Rosette";
import { addressUrl, repoUrl } from "@/lib/env";
import { fmtInt, pct, scan, usdFmt } from "@/lib/scan";

export const metadata: Metadata = {
  title: "Evidence",
  description:
    "Real address-poisoning attempts on Ethereum mainnet, checked against Second Look's rule, with the method written down before the data was pulled.",
};

const etherscanTx = (h: string) => `https://etherscan.io/tx/${h}`;
const etherscanAddress = (a: string) => `https://etherscan.io/address/${a}`;

export default function ProofPage() {
  const prereg = `${repoUrl}/blob/main/proof/PREREGISTERED.md`;
  const results = `${repoUrl}/tree/main/proof/results`;
  return (
    <div className="wrap">
      <section className="try-head">
        <p className="label">Evidence</p>
        <h1 className="h1">Real attacks, checked against the rule</h1>
        <p className="lede">
          We didn&apos;t plant these. They are poisoning attempts made by real scammers against real wallets on Ethereum mainnet, found
          with a method we wrote down before looking.
        </p>
      </section>

      <section className="section" style={{ borderTop: 0, paddingTop: 24 }}>
        <div className="section-grid">
          <div>
            <h2 className="h2">The method, in four lines</h2>
            <ol className="method">
              <li>
                Take every USDT and USDC transfer of <strong>zero</strong> on Ethereum in one day, sent by someone other than the wallet it
                comes from. Only a third party makes those, and only to plant a line in that wallet&apos;s history.
              </li>
              <li>
                Pair each one with the wallet&apos;s last real payment in the hour before. That&apos;s the address being imitated, found by
                timing, not by looks.
              </li>
              <li>Ask the rule: would a book holding the real payee refuse the planted address?</li>
              <li>
                As a control, ask the same of ordinary pairs of payments to two different people. The rule should let those through.
              </li>
            </ol>
            <p className="source">
              <a href={prereg} target="_blank" rel="noreferrer">
                Pre-registration
              </a>{" "}
              (committed before the first scan), the script and the raw counts are in the repository.
            </p>
          </div>
          <div>
            {scan.ready ? (
              <div className="figure-row" style={{ marginTop: 0 }}>
                <div>
                  <p className="figure">{fmtInt(scan.paired)}</p>
                  <p>attempts paired with the payment they imitated, {scan.windowLabel}</p>
                </div>
                <div>
                  <p className="figure">{pct(scan.pairedRefused, scan.paired)}</p>
                  <p>refused by the rule (first 3 and last 3 characters)</p>
                </div>
                <div>
                  <p className="figure">{fmtInt(scan.controls?.flagged)}</p>
                  <p>of {fmtInt(scan.controls?.distinctPairs)} ordinary payment pairs flagged by mistake</p>
                </div>
                <div>
                  <p className="figure">{usdFmt(scan.losses?.totalUsd)}</p>
                  <p>
                    sent to planted addresses afterwards, in {fmtInt(scan.losses?.count)} payments by {fmtInt(scan.losses?.victims)} wallets
                  </p>
                </div>
              </div>
            ) : (
              <p className="result">
                The scan of 25 Nov 2026 is running. Its numbers appear here once they are checked, along with any deviation from the
                pre-registered plan.
              </p>
            )}
          </div>
        </div>
      </section>

      {scan.ready && scan.cases?.length ? (
        <section className="section">
          <h2 className="h2">Money that went to a planted address</h2>
          <p className="muted" style={{ maxWidth: "var(--measure)" }}>
            Each row is a wallet that paid the scammer&apos;s look-alike after the attempt. Rosettes are drawn from the full address.
          </p>
          <div className="cases">
            {scan.cases.slice(0, 6).map((c) => (
              <article key={c.lossTx} className="cert case">
                <div className="cert-head">
                  <span className="label">
                    {c.token} · {c.lostAt ?? ""}
                  </span>
                  <a href={etherscanTx(c.lossTx)} target="_blank" rel="noreferrer" className="mono">
                    {usdFmt(c.amountUsd)} lost ↗
                  </a>
                </div>
                <div className="compare">
                  <div className="compare-row">
                    <Rosette address={c.imitated} size={40} ink="back" />
                    <div>
                      <span className="label">Paid for real</span>
                      <br />
                      <AddressText address={c.imitated} />
                    </div>
                  </div>
                  <div className="compare-row">
                    <Rosette address={c.planted} size={40} ink="seal" />
                    <div>
                      <span className="label">
                        Planted (
                        <a href={etherscanTx(c.attemptTx)} target="_blank" rel="noreferrer">
                          attempt
                        </a>
                        )
                      </span>
                      <br />
                      <AddressText address={c.planted} against={c.imitated} />
                    </div>
                  </div>
                </div>
                <p className="source">
                  Wallet{" "}
                  <a href={etherscanAddress(c.victim)} target="_blank" rel="noreferrer">
                    {shortAddress(c.victim)}
                  </a>
                  . Shares the first {c.leading} and last {c.trailing} characters: Second Look refuses it.
                </p>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {scan.ready && scan.sensitivity?.length ? (
        <section className="section">
          <div className="section-grid">
            <div>
              <h2 className="h2">Why three and three</h2>
              <p className="muted">
                Stricter rules miss attempts; looser ones flag honest payees. These are for context only: the contract&apos;s rule was fixed
                before the scan.
              </p>
            </div>
            <div className="scroll-x">
              <table className="table">
                <thead>
                  <tr>
                    <th>Rule</th>
                    <th>Attempts refused</th>
                    <th>Ordinary pairs flagged</th>
                  </tr>
                </thead>
                <tbody>
                  {scan.sensitivity.map((s) => (
                    <tr key={s.name}>
                      <td>{s.label}</td>
                      <td className="num">{pct(s.pairedRefused, scan.paired)}</td>
                      <td className="num">{fmtInt(s.controlsFlagged)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}

      {scan.ready ? (
        <section className="section">
          <h2 className="h2">Checked by the deployed contract</h2>
          {scan.onchain ? (
            <p style={{ maxWidth: "var(--measure)" }}>
              Every paired attempt was also put to the contract&apos;s own <code>isLookAlike</code> on Aevum (
              <a href={addressUrl(scan.onchain.contract)} target="_blank" rel="noreferrer">
                {shortAddress(scan.onchain.contract)}
              </a>
              ). It agreed with the script on {fmtInt(scan.onchain.agreed)} of {fmtInt(scan.onchain.checked)}.
            </p>
          ) : (
            <p className="muted">This runs once the contract is live on Aevum testnet.</p>
          )}
          <p className="source">
            Data: Ethereum mainnet blocks {fmtInt(scan.blocks?.start)} to {fmtInt(scan.blocks?.end)}, read from public nodes and
            cross-checked between them ({scan.crossCheckAgreed ? "all counts agreed" : "see the results"}).{" "}
            <a href={results} target="_blank" rel="noreferrer">
              Raw results
            </a>
            .
          </p>
        </section>
      ) : null}

      <section className="close">
        <p className="display">A forgery passes a glance. It doesn&apos;t pass a second look.</p>
        <Link className="btn" href="/try">
          Try it, no wallet needed
        </Link>
      </section>
    </div>
  );
}

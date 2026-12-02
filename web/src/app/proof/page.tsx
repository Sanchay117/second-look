import type { Metadata } from "next";
import Link from "next/link";
import { shortAddress } from "@aevum-kit/aevum";
import { AddressText } from "@/components/AddressText";
import { Rosette } from "@/components/Rosette";
import { addressUrl, repoUrl } from "@/lib/env";
import { fmtInt, fmtWord, pct, scan, usdFmt, usdShort, type Explored } from "@/lib/scan";

export const metadata: Metadata = {
  title: "Evidence",
  description:
    "One day of real address poisoning on Ethereum mainnet, checked against Second Look's rule, with the method and the expected answers written down before the data was pulled.",
};

const etherscanTx = (h: string) => `https://etherscan.io/tx/${h}`;
const etherscanAddress = (a: string) => `https://etherscan.io/address/${a}`;
const PLOT_PX = 210;

/** "In a random sample of 100 of them, 62 copy …": the exploratory check, said plainly. */
function exploredSentence(e: Explored, what: string) {
  const parts: string[] = [];
  if (e.copiesPayee) parts.push(`${fmtInt(e.copiesPayee)} copy another payee the wallet paid in the day before`);
  if (e.copiesPayer) parts.push(`${fmtInt(e.copiesPayer)} copy someone who paid the wallet in the hour before`);
  const placed = parts.length ? parts.join(" and ") : "none copies anyone else the wallet dealt with";
  return `In a random sample of ${fmtInt(e.sampled)} ${what}, checked after the scan, ${placed}; we couldn't place ${fmtInt(e.unexplained)}.`;
}

export default function ProofPage() {
  const prereg = `${repoUrl}/blob/main/proof/PREREGISTERED.md`;
  const writeUp = `${repoUrl}/blob/main/proof/results/RESULTS.md`;
  const data = `${repoUrl}/tree/main/proof/results`;
  const weaker = scan.weakerEnd ?? [];
  const tallest = Math.max(1, ...weaker.map((w) => w.count));
  const between = weaker.filter((w) => w.copied >= 1 && w.copied <= 3).reduce((s, w) => s + w.count, 0);
  const explored = scan.explored ?? null;
  const placedShare = explored ? (explored.allowed.copiesPayer + explored.allowed.copiesPayee) / Math.max(1, explored.allowed.sampled) : 0;
  const loss = scan.cases?.[0];
  const controls = scan.controls;

  return (
    <div className="wrap">
      <section className="try-head">
        <p className="label">Evidence</p>
        <h1 className="h1">Real attacks, checked against the rule</h1>
        <p className="lede">
          We didn&apos;t plant these. They are poisoning attempts by real scammers against real wallets on Ethereum mainnet, found with a
          method we wrote down before looking. Where the data didn&apos;t match what we expected, this page says so.
        </p>
      </section>

      <section className="section" style={{ borderTop: 0, paddingTop: 24 }}>
        <div className="section-grid">
          <div>
            <h2 className="h2">The method, in four lines</h2>
            <ol className="method">
              <li>
                Take every USDT and USDC transfer of <strong>zero</strong> on Ethereum in one day, sent by someone other than the wallet it
                comes from. Its only effect is a line in that wallet&apos;s history.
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
              (committed before the first scan), the scripts, the raw counts and every paired attempt are in the repository.
            </p>
          </div>
          <div>
            {scan.ready ? (
              <div className="figure-row compact" style={{ marginTop: 0 }}>
                <div>
                  <p className="figure">{fmtInt(scan.pairedRefused)}</p>
                  <p>
                    look-alikes of a payee the wallet had just paid, planted on {scan.windowLabel} in {fmtInt(scan.refusedVictims)}{" "}
                    wallets&apos; histories
                  </p>
                </div>
                <div>
                  <p className="figure">{Math.round(scan.medianMinutes ?? 0)} min</p>
                  <p>
                    median time from the real payment to the look-alike; {fmtInt(scan.withinMinute)} came within a minute
                  </p>
                </div>
                <div>
                  <p className="figure">{fmtInt(scan.planters)}</p>
                  <p>
                    addresses sent them all, and {pct(scan.fromPlanters, scan.attempts)} of the {fmtInt(scan.attempts)} third-party zero
                    transfers that day
                  </p>
                </div>
                <div>
                  <p className="figure">{fmtInt(controls?.flagged)}</p>
                  <p>
                    of {fmtInt(controls?.distinctPairs)} ordinary payment pairs flagged, {fmtInt(controls?.runs)} of them from{" "}
                    {fmtWord(controls?.runSenders)} wallets paying runs of look-alikes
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

      {scan.ready && weaker.length ? (
        <section className="section">
          <div className="section-grid">
            <div>
              <h2 className="h2">Four and four, or nothing in common</h2>
              <p style={{ maxWidth: "var(--measure)" }}>
                Every attempt that followed a real payment, by how many characters it copies of that payee at its weaker end.{" "}
                {fmtInt(scan.exact44)} copy exactly the first four and the last four. Between nothing and four there is almost nothing:{" "}
                {fmtInt(between)} of {fmtInt(scan.paired)}. The rule draws its line at three, in that gap.
              </p>
              <p className="muted" style={{ maxWidth: "var(--measure)" }}>
                Of the {fmtInt(scan.pairedAllowed)} the rule allows, {fmtInt(scan.allowedChance)} share no more with that payee than
                unrelated addresses do by chance, and {fmtInt(scan.allowedFromTopFour)} come from the same four senders as the
                look-alikes. {explored ? exploredSentence(explored.allowed, "of them") : null}{" "}
                {explored && placedShare >= 0.5
                  ? "So most are aimed at someone else the wallet pays, which pairing by the last payment can't see."
                  : "Timing alone can't tell whom they imitate."}
              </p>
            </div>
            <figure className="shape-chart">
              <div
                className="shape-plot"
                role="img"
                aria-label={`Attempts by characters copied at the weaker end: ${weaker.map((w) => `${w.label}, ${fmtInt(w.count)}`).join("; ")}. The rule refuses 3 or more.`}
              >
                {weaker.map((w) => (
                  <div key={w.label} className={`shape-col${w.copied >= 3 ? " refused" : ""}${w.copied === 3 ? " first-refused" : ""}`}>
                    <span className="shape-count">{fmtInt(w.count)}</span>
                    <span className="shape-bar" style={{ height: `${Math.max(2, Math.round((w.count / tallest) * PLOT_PX))}px` }} />
                  </div>
                ))}
              </div>
              <div className="shape-axis" aria-hidden="true">
                {weaker.map((w) => (
                  <span key={w.label}>{w.label}</span>
                ))}
              </div>
              <figcaption className="source">
                Characters copied at the weaker end, {scan.windowLabel}. Red: refused by the rule, which needs three at each end.
              </figcaption>
            </figure>
          </div>
        </section>
      ) : null}

      {scan.ready ? (
        <section className="section">
          <h2 className="h2">What we expected, and what we found</h2>
          <div className="scroll-x">
            <table className="table expect">
              <thead>
                <tr>
                  <th>Pre-registered</th>
                  <th>Expected</th>
                  <th>Found</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>1. Attempts that follow a real payment are refused</td>
                  <td>All</td>
                  <td>
                    {fmtInt(scan.pairedRefused)} of {fmtInt(scan.paired)} ({pct(scan.pairedRefused, scan.paired)}). Nearly all the rest share
                    no more with that payee than chance, and come from the same senders
                    {explored && placedShare >= 0.5 ? "; in a sample, most copy another payee the wallet paid that day" : ""}.
                  </td>
                </tr>
                <tr>
                  <td>2. Ordinary payments to two different people are allowed</td>
                  <td>All</td>
                  <td>
                    All but {fmtInt(controls?.flagged)} of {fmtInt(controls?.distinctPairs)}. {fmtInt(controls?.runs)} of those are{" "}
                    {fmtWord(controls?.runSenders)} wallets paying runs of addresses shaped alike
                    {controls?.runExample ? (
                      <>
                        , such as {fmtWord(controls.runExample.count)} shaped <span className="mono">{controls.runExample.shape}</span>
                      </>
                    ) : null}
                    . The other {fmtWord(controls?.others)} are two pairs of addresses that each turn up twice.
                  </td>
                </tr>
                <tr>
                  <td>3. Money later paid to a planted address</td>
                  <td>Count it</td>
                  <td>
                    {loss ? (
                      <>
                        One look-alike paid: {usdFmt(loss.amountUsd)} {loss.token} on {loss.lostOn}.{" "}
                      </>
                    ) : (
                      <>No look-alike paid by {scan.losses?.searchedTo}. </>
                    )}
                    Our broader definition counted {usdShort(scan.allLosses?.totalUsd)}, but {fmtInt(scan.allLosses?.contractVictims)} of its{" "}
                    {fmtInt(scan.allLosses?.victims)} payers are contracts, and only{" "}
                    {fmtWord(scan.allLosses?.fromPlanters)} of its {fmtInt(scan.allLosses?.count)} payments followed a zero transfer from the
                    scammers{loss && scan.allLosses?.fromPlanters === 1 ? ": that one" : ""}.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="source">
            Every number, with the reasoning behind each miss:{" "}
            <a href={writeUp} target="_blank" rel="noreferrer">
              RESULTS.md
            </a>
            .
          </p>
        </section>
      ) : null}

      {scan.ready && loss ? (
        <section className="section">
          <div className="section-grid">
            <div>
              <h2 className="h2">The one that got paid</h2>
              <p style={{ maxWidth: "var(--measure)" }}>
                On {loss.lostOn}, this wallet sent {usdFmt(loss.amountUsd)} {loss.token} to a look-alike planted in its history on{" "}
                {scan.windowLabel}. It is the only one we found by {scan.losses?.searchedTo}. Researchers count about one success in 41,000
                attempts, so one in {fmtInt(scan.pairedRefused)} is about what you&apos;d expect.
              </p>
              <p className="muted" style={{ maxWidth: "var(--measure)" }}>
                Had the real payee been saved in a Second Look book, the contract would have refused this payment.
              </p>
            </div>
            <article className="cert case">
              <div className="cert-head">
                <span className="label">
                  {loss.token} · {loss.lostAt ?? ""}
                </span>
                <a href={etherscanTx(loss.lossTx)} target="_blank" rel="noreferrer" className="mono">
                  {usdFmt(loss.amountUsd)} lost ↗
                </a>
              </div>
              <div className="compare">
                <div className="compare-row">
                  <Rosette address={loss.imitated} size={40} ink="back" />
                  <div>
                    <span className="label">Paid for real</span>
                    <br />
                    <AddressText address={loss.imitated} />
                  </div>
                </div>
                <div className="compare-row">
                  <Rosette address={loss.planted} size={40} ink="seal" />
                  <div>
                    <span className="label">
                      Planted (
                      <a href={etherscanTx(loss.attemptTx)} target="_blank" rel="noreferrer">
                        attempt
                      </a>
                      )
                    </span>
                    <br />
                    <AddressText address={loss.planted} against={loss.imitated} />
                  </div>
                </div>
              </div>
              <p className="source">
                Wallet{" "}
                <a href={etherscanAddress(loss.victim)} target="_blank" rel="noreferrer">
                  {shortAddress(loss.victim)}
                </a>
                . Shares the first {loss.leading} and last {loss.trailing} characters: Second Look refuses it.
              </p>
            </article>
          </div>
        </section>
      ) : null}

      {scan.ready && scan.sensitivity?.length ? (
        <section className="section">
          <div className="section-grid">
            <div>
              <h2 className="h2">Why three and three</h2>
              <p className="muted">
                Stricter rules miss attempts; looser ones flag honest payees. A rule of four and four would have let{" "}
                {fmtInt(scan.atThreshold)} look-alikes through. These are for context only: the contract&apos;s rule was fixed before the
                scan.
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
                      <td className="num">{fmtInt(s.pairedRefused)}</td>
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
              Every paired attempt and every flagged control was also put to the contract&apos;s own <code>isLookAlike</code> on Aevum (
              <a href={addressUrl(scan.onchain.contract)} target="_blank" rel="noreferrer">
                {shortAddress(scan.onchain.contract)}
              </a>
              ). It agreed with the analysis on {fmtInt(scan.onchain.agreed)} of {fmtInt(scan.onchain.checked)} distinct pairs.
            </p>
          ) : (
            <p className="muted">This runs once the contract is live on Aevum testnet.</p>
          )}
          <p className="source">
            Data: Ethereum mainnet blocks {fmtInt(scan.blocks?.start)} to {fmtInt(scan.blocks?.end)}, read from four public nodes and
            cross-checked between them ({scan.crossCheckAgreed ? "all counts agreed" : "see the results"}).{" "}
            <a href={data} target="_blank" rel="noreferrer">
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

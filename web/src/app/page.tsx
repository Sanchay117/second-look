import type { CSSProperties } from "react";
import Link from "next/link";
import { makeLookAlike, shortAddress } from "@aevum-kit/aevum";
import { AddressText } from "@/components/AddressText";
import { LiveBlock } from "@/components/LiveBlock";
import { Rosette } from "@/components/Rosette";
import { Stamp } from "@/components/Stamp";
import { addressUrl, BOOK, KEMI, networkLabel, repoUrl } from "@/lib/env";
import { MARK_SEED } from "@/lib/mark";
import { fmtInt, fmtWord, scan } from "@/lib/scan";

/** Used only if NEXT_PUBLIC_KEMI isn't set, so the page still renders before the demo is configured. */
const SAMPLE_KEMI = "0xe4bd5c6a0b4f2b8e0d3f1c9a7e5b3d1f0a2cb722";

export default function Home() {
  const kemi = KEMI ?? SAMPLE_KEMI;
  const look = makeLookAlike(kemi as `0x${string}`);
  const contractUrl = BOOK ? addressUrl(BOOK) : undefined;

  return (
    <>
      {/* ---------------------------------------------------------------- hero */}
      <section className="hero hero-in">
        <div className="wrap hero-grid">
          <div>
            <p className="label">A payee book on QDay&apos;s Aevum testnet</p>
            <h1 className="display wordmark">
              Second <em>Look</em>
            </h1>
            <p className="lede">
              A payee book that refuses look-alike addresses. For people who pay in stablecoins, and the AI agents that pay for them.
            </p>
            <div className="hero-actions">
              <Link className="btn" href="/try">
                Try it, no wallet needed
              </Link>
              <Link href="/proof">Read the evidence</Link>
            </div>
            <div className="live">
              <span className="net">
                <span className="net-dot" aria-hidden="true" />
                {networkLabel}
              </span>
              <LiveBlock />
              {BOOK ? (
                <span>
                  contract{" "}
                  {contractUrl ? (
                    <a href={contractUrl} target="_blank" rel="noreferrer">
                      {shortAddress(BOOK)} ↗
                    </a>
                  ) : (
                    <b>{shortAddress(BOOK)}</b>
                  )}
                </span>
              ) : (
                <span>contract not deployed yet</span>
              )}
              <span>test tokens only</span>
            </div>
          </div>

          <div className="specimens" aria-label="Kemi's address, and a look-alike planted in your history">
            <article className="cert specimen">
              <Rosette address={kemi} size={104} ink="back" />
              <div>
                <div className="cert-head">
                  <span className="label">Genuine · in your book</span>
                </div>
                <p className="cert-name">Kemi</p>
                <p className="specimen-short">{shortAddress(kemi)}</p>
                <AddressText address={kemi} />
              </div>
            </article>
            <article className="cert specimen specimen-forged">
              <Rosette address={look} size={104} ink="plate" />
              <div>
                <div className="cert-head">
                  <span className="label">From your history</span>
                </div>
                <p className="cert-name">Kemi?</p>
                <p className="specimen-short">{shortAddress(look)}</p>
                <div className="loupe-track">
                  <AddressText address={look} against={kemi} />
                  <span className="loupe" style={{ "--at": "50%" } as CSSProperties} aria-hidden="true" />
                </div>
              </div>
              <Stamp strike={false} />
            </article>
            <p className="source">
              Same first four characters, same last four. A different rosette, because each one is drawn from the whole address.
            </p>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------- the turn */}
      <section className="section">
        <div className="wrap section-grid">
          <div>
            <p className="label">The trick</p>
            <h2 className="h1">Your wallet shows the corners. So does the forgery.</h2>
          </div>
          <div>
            <div className="corners" aria-label="Two lines from a wallet's history">
              <div className="corners-row">
                <span>{shortAddress(kemi)}</span>
                <small>you paid Kemi</small>
              </div>
              <div className="corners-row">
                <span>{shortAddress(look)}</span>
                <small>planted by a scammer</small>
              </div>
            </div>
            <p className="lede" style={{ marginTop: 24 }}>
              Address poisoning: right after you pay someone, a scammer puts a worthless transfer in your history, to an address that
              starts and ends like theirs. Next time you copy from your history, you copy the scammer&apos;s.
            </p>
            <div className="figure-row">
              <div>
                <p className="figure">270M</p>
                <p>poisoning attempts on Ethereum and BNB Smart Chain, July 2022 to June 2024</p>
              </div>
              <div>
                <p className="figure">$83.8M</p>
                <p>lost to them in that time, at least</p>
              </div>
            </div>
            <p className="source">
              <a href="https://www.usenix.org/conference/usenixsecurity25/presentation/tsuchiya" target="_blank" rel="noreferrer">
                Tsuchiya, Dong, Soska and Christin, USENIX Security 2025
              </a>
              .
              {scan.ready ? (
                <>
                  {" "}
                  On {scan.windowLabel} alone, we found {fmtInt(scan.pairedRefused)} more on Ethereum&apos;s USDT and USDC, planted a
                  median of {Math.round(scan.medianMinutes ?? 0)} minutes after a real payment. <Link href="/proof">See the scan</Link>.
                </>
              ) : null}
            </p>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------- the thread */}
      <section className="section">
        <div className="wrap thread">
          <div>
            <p className="label">Boston, June 1864</p>
            <blockquote>
              When a third to half of the paper money in circulation was fake, you didn&apos;t study the forgery. You held the note against
              the genuine article.
            </blockquote>
            <p className="lede" style={{ marginTop: 28 }}>
              Laban Heath&apos;s <em>Infallible Counterfeit Detector at Sight</em> printed genuine engravings from the government&apos;s own
              plates. His rule: real notes are engraved by machine, and no forger&apos;s hand can match machine work.
            </p>
            <p style={{ maxWidth: "var(--measure)" }}>
              Second Look is that book, for addresses: the genuine list of who you pay, checked by the contract every time money moves. The
              rosettes on this site keep Heath&apos;s rule too. Each is turned by machine from an address&apos;s full hash, so a look-alike
              that copies the ends still gets a different one.
            </p>
            <p className="source">
              The Secret Service, founded in 1865 to fight counterfeiting, puts the fakes at one-third to one-half of the currency of the
              day.
            </p>
          </div>
          <Rosette address={BOOK ?? MARK_SEED} size={300} ink="intaglio" className="turning thread-rosette" />
        </div>
      </section>

      {/* ---------------------------------------------------------------- how it works */}
      <section className="section">
        <div className="wrap">
          <p className="label">How it works</p>
          <h2 className="h1">Three rules, kept by the contract</h2>
          <div className="articles">
            <article className="article">
              <p className="article-no">I</p>
              <h3>Save who you pay, by name</h3>
              <p>
                Kemi, {shortAddress(kemi)}. Any address you save, paste to pay or get on an invoice that shares its first three and last
                three characters with someone in your book is refused, on chain.
              </p>
            </article>
            <article className="article">
              <p className="article-no">II</p>
              <h3>New payees wait a day</h3>
              <p>
                A new name can be paid after 24 hours, or at once if the payee confirms from their own address or sends you a card
                signed by it. A scammer can&apos;t sign for Kemi&apos;s.
              </p>
            </article>
            <article className="article">
              <p className="article-no">III</p>
              <h3>Agents pay from the book, never from a paste</h3>
              <p>
                Your AI agent gets a key that pays saved names only, under a cap per payment and per day, until it expires or you revoke
                it. A forwarded email can&apos;t add a payee, and an invoice gets paid only if its address is in your book.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------- try + proof */}
      <section className="section">
        <div className="wrap section-grid">
          <div>
            <p className="label">Try it</p>
            <h2 className="h1">Watch it refuse, in about four minutes</h2>
            <p className="lede">
              You get a test wallet in your browser with a little tUSD8, QDay&apos;s test dollar. Save Kemi and Ravi from their cards, pay
              both with one signature, watch a scammer plant a look-alike in your history, and try to pay it. Then give an AI agent a key
              and hand it a forged invoice.
            </p>
            <Link className="btn" href="/try">
              Start, no wallet needed
            </Link>
          </div>
          <div>
            <p className="label">What you can check</p>
            <ul className="proof-list">
              <li>
                <strong>Every step is a transaction</strong>
                <span>
                  On Aevum testnet, each with an explorer link. A refusal is a failed transaction, not a message from our server.
                  {contractUrl && BOOK ? (
                    <>
                      {" "}
                      Contract{" "}
                      <a href={contractUrl} target="_blank" rel="noreferrer">
                        {shortAddress(BOOK)}
                      </a>
                      .
                    </>
                  ) : null}
                </span>
              </li>
              <li>
                <strong>The rule was written down first</strong>
                <span>
                  We registered the rule and the test before pulling any real data.{" "}
                  <a href={`${repoUrl}/blob/main/proof/PREREGISTERED.md`} target="_blank" rel="noreferrer">
                    Read it
                  </a>
                  .
                </span>
              </li>
              <li>
                <strong>Real attacks, not ones we planted</strong>
                <span>
                  {scan.ready ? (
                    <>
                      On {scan.windowLabel}, {fmtWord(scan.planters)} addresses planted {fmtInt(scan.pairedRefused)} look-alikes of payees
                      that wallets on Ethereum had just paid. Nearly all copy four or more characters at each end; the rule refuses from
                      three. Of {fmtInt(scan.controls?.distinctPairs)} pairs of ordinary payments, it flagged {fmtInt(scan.controls?.flagged)}.{" "}
                      <Link href="/proof">The evidence</Link>, including what it lets through.
                    </>
                  ) : (
                    <>A scan of real poisoning on Ethereum mainnet, USDT and USDC, 25 Nov 2026. Results are being checked.</>
                  )}
                </span>
              </li>
              <li>
                <strong>Open source</strong>
                <span>
                  MIT licensed, with tests against the real tUSD8.{" "}
                  <a href={repoUrl} target="_blank" rel="noreferrer">
                    The code
                  </a>
                  .
                </span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------- close */}
      <section className="close">
        <div className="wrap">
          <div className="close-pair" aria-hidden="true">
            <Rosette address={kemi} size={88} ink="back" />
            <Rosette address={look} size={88} ink="seal" />
          </div>
          <p className="display">A forgery passes a glance. It doesn&apos;t pass a second look.</p>
          <Link className="btn" href="/try">
            Try it, no wallet needed
          </Link>
        </div>
      </section>
    </>
  );
}

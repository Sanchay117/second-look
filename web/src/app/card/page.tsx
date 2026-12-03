import type { Metadata } from "next";
import Link from "next/link";
import { parseCardParams, payeeCardTypes, secondLookDomain, shortAddress } from "@aevum-kit/aevum";
import { AddressText } from "@/components/AddressText";
import { Rosette } from "@/components/Rosette";
import { addressUrl, BOOK, chain, networkLabel } from "@/lib/env";
import { publicClient } from "@/lib/server/chain";

export const metadata: Metadata = {
  title: "Payee card",
  description: "A payee card: a link signed by the address it names. Save it in Second Look and the payee is confirmed at once, with no address copied from history.",
};

/**
 * /card?a=&n=&d=&s=  A payee's card, as they would send it. The page checks the signature against the
 * address on the card (EOAs and ERC-1271 smart accounts), and says how to save it.
 */
export default async function CardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const q = new URLSearchParams();
  for (const k of ["a", "n", "d", "s"]) {
    const v = raw[k];
    if (typeof v === "string") q.set(k, v);
  }
  const card = parseCardParams(q);

  if (!card || !BOOK) {
    return (
      <div className="wrap">
        <section className="try-head">
          <p className="label">Payee card</p>
          <h1 className="h1">This isn&apos;t a whole card</h1>
          <p className="lede">
            A card link carries an address, a name, an expiry and the signature of that address. Part of this one is missing. Ask the
            payee to send it again, or see two sample cards in <Link href="/try">the demo</Link>.
          </p>
        </section>
      </div>
    );
  }

  const valid = await publicClient
    .verifyTypedData({
      address: card.account,
      domain: secondLookDomain(chain.id, BOOK),
      types: payeeCardTypes,
      primaryType: "PayeeCard",
      message: { account: card.account, name: card.name, deadline: card.deadline },
      signature: card.signature,
    })
    .catch(() => false);
  const expires = new Date(Number(card.deadline) * 1000);
  const expired = expires.getTime() < Date.now();
  const bookUrl = addressUrl(BOOK);

  return (
    <div className="wrap">
      <section className="try-head">
        <p className="label">Payee card · {networkLabel}</p>
        {valid && !expired ? (
          <>
            <h1 className="h1">Pay {card.name} from your book, not your history</h1>
            <p className="lede">
              {card.name} sent you this card so you never have to copy their address. It&apos;s signed by the address on it, so saving it
              in Second Look confirms the entry at once.
            </p>
          </>
        ) : (
          <>
            <h1 className="h1">{expired ? "This card has expired" : "Don't save this card"}</h1>
            <p className="lede">
              {expired
                ? "Cards expire so a lost one can't be used forever. Ask the payee for a new one."
                : "Someone changed this card after it was signed, or it was never signed by the address on it. Second Look would refuse to save it."}
            </p>
          </>
        )}
      </section>

      <section className="cert" style={{ maxWidth: 640 }}>
        <div className="cert-head">
          <span className="label">Payee card</span>
          {expired ? (
            <span className="pill pill-wait">expired</span>
          ) : valid ? (
            <span className="pill pill-ok">signed by this address</span>
          ) : (
            <span className="pill pill-seal">signature doesn&apos;t match</span>
          )}
        </div>
        <div className="compare-row">
          <Rosette address={card.account} size={96} ink={valid && !expired ? "back" : "seal"} title={`${card.name}'s rosette`} />
          <div>
            <div className="cert-name">{card.name}</div>
            <AddressText address={card.account} />
          </div>
        </div>
        <dl className="kv">
          <dt>Valid until</dt>
          <dd>{expires.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</dd>
          <dt>For Second Look at</dt>
          <dd>
            {bookUrl ? (
              <a href={bookUrl} target="_blank" rel="noreferrer" className="mono">
                {shortAddress(BOOK)} ↗
              </a>
            ) : (
              <code>{shortAddress(BOOK)}</code>
            )}
          </dd>
        </dl>
        <p className="source">
          {valid
            ? "Checked just now: this signature comes from the address above. Nobody can swap the address in this link without breaking it."
            : "The signature doesn't come from the address above. Don't save it; ask the payee for a new card."}
        </p>
      </section>

      <section className="section" style={{ maxWidth: 640 }}>
        <h2 className="h2">Saving it</h2>
        <p>
          One call, <code>addPayeeWithCard(account, name, deadline, signature)</code>, saves {card.name} under this name, confirmed and
          payable now. The look-alike rule still runs: if this address shares its first 3 and last 3 characters with someone already in
          your book, the book refuses it, card or no card.
        </p>
        <p>
          The same card works for everyone who pays {card.name}; it isn&apos;t tied to one book. To see a card saved and paid, with no
          wallet, try <Link href="/try">the demo</Link>.
        </p>
      </section>
    </div>
  );
}

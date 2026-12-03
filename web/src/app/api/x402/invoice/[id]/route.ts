import { NextResponse } from "next/server";
import { decodePaymentHeader, encodeHeader, invoice, isInvoiceId, NETWORK_NAME, requirements, settle } from "@/lib/server/invoices";
import { asAddress, fail, failWith } from "@/lib/server/http";
import { clientIp, limited } from "@/lib/server/limits";

/**
 * GET /api/x402/invoice/{id}?owner=0x…   an invoice behind an x402-style paywall.
 *
 *   no X-PAYMENT header  →  402 with the payment requirements (amount, payTo, asset, the book)
 *   X-PAYMENT: base64({ x402Version: 1, scheme: "second-look", network, payload: { txHash } })
 *                        →  200 and the paid invoice, once the server finds the book's Paid event
 *
 * Try it:  curl -i "$SITE/api/x402/invoice/kemi-december?owner=0x…"
 */
export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const owner = asAddress(url.searchParams.get("owner"));
  if (!isInvoiceId(id)) return fail("No such invoice. Try kemi-december or kemi-december-updated.", 404);
  if (!owner) return fail("Add ?owner=0x… : the wallet this invoice is billed to.");
  const inv = invoice(id);
  if (!inv) return fail("Second Look isn't set up on this network yet.", 503);
  if (limited(`x402:ip:${clientIp(req)}`, 120, 3_600_000)) return fail("Too many requests. Wait a few minutes.", 429);

  const resource = `${url.origin}${url.pathname}?owner=${owner}`;
  const txHash = decodePaymentHeader(req.headers.get("x-payment"));
  if (!txHash) return NextResponse.json(requirements(inv, owner, resource), { status: 402 });

  try {
    const s = await settle(inv, owner, txHash);
    if (!s.ok) return NextResponse.json({ ...requirements(inv, owner, resource), error: s.reason }, { status: 402 });
    return NextResponse.json(
      { invoice: { from: inv.from, number: inv.number, description: inv.description, amount: inv.amount, currency: "tUSD8" }, status: "paid", transaction: txHash, block: s.block?.toString() },
      { headers: { "x-payment-response": encodeHeader({ success: true, transaction: txHash, network: NETWORK_NAME, payer: s.payer }) } },
    );
  } catch (e) {
    return failWith("x402", e);
  }
}

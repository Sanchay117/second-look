import { NextResponse } from "next/server";
import { parseUnits } from "viem";
import { readBook } from "@/lib/book";
import { BOOK, KEMI } from "@/lib/env";
import { payAsAgent, payInvoiceAsAgent } from "@/lib/server/agent";
import { agentFor, publicClient } from "@/lib/server/chain";
import { asAddress, body, fail, failWith } from "@/lib/server/http";
import { invoice, isInvoiceId } from "@/lib/server/invoices";
import { clientIp, limited } from "@/lib/server/limits";

/**
 * "What if the model had obeyed?" Skips the model and submits the agent key's payment exactly as asked,
 * even when the contract will refuse it, so the refusal is a real failed transaction.
 *
 *   POST /api/agent/attempt { owner, invoice }        pay an invoice link's payTo through the book
 *   POST /api/agent/attempt { owner, amount, memo }   pay Kemi this amount
 */
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const b = await body(req);
  const owner = asAddress(b?.owner);
  const invoiceId = b?.invoice;
  const amountText = typeof b?.amount === "string" ? b.amount.trim() : "";
  const memo = typeof b?.memo === "string" ? b.memo.slice(0, 31) : "Injected instruction";
  if (!owner) return fail("That isn't an address.");
  if (invoiceId !== undefined && !isInvoiceId(invoiceId)) return fail("No such invoice.");
  if (invoiceId === undefined && !/^\d{1,4}(\.\d{1,6})?$/.test(amountText)) return fail("Amount must look like 5 or 0.50.");
  if (!BOOK || !KEMI) return fail("Second Look isn't deployed on this network yet.", 503);
  const agent = agentFor(owner);
  if (!agent) return fail("The demo agent key isn't configured on this server.", 503);
  if (limited(`attempt:ip:${clientIp(req)}`, 12, 3_600_000)) return fail("Too many attempts. Wait a few minutes.", 429);

  try {
    const book = await readBook(publicClient, BOOK, owner);
    if (isInvoiceId(invoiceId)) {
      const inv = invoice(invoiceId);
      if (!inv) return fail("Second Look isn't set up on this network yet.", 503);
      return NextResponse.json({ action: await payInvoiceAsAgent(owner, agent, book, inv, { allowRevert: true }) });
    }
    const kemi = KEMI.toLowerCase();
    const kemiEntry = book.entries.find((e) => e.account.toLowerCase() === kemi);
    if (!kemiEntry) return fail("Save Kemi first.", 409);
    const action = await payAsAgent(owner, agent, book, kemiEntry.id, parseUnits(amountText, 6), memo, { allowRevert: true });
    return NextResponse.json({ action });
  } catch (e) {
    return failWith("attempt", e);
  }
}

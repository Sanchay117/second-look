import { NextResponse } from "next/server";
import { parseUnits } from "viem";
import { readBook } from "@/lib/book";
import { BOOK, KEMI } from "@/lib/env";
import { payAsAgent } from "@/lib/server/agent";
import { agentFor, publicClient } from "@/lib/server/chain";
import { asAddress, body, fail, failWith } from "@/lib/server/http";
import { clientIp, limited } from "@/lib/server/limits";

/**
 * POST /api/agent/attempt { owner, amount, memo }: "what if the model had obeyed?"
 * Skips the model and submits the agent key's payment to Kemi exactly as asked, even when the contract
 * will refuse it, so the refusal is a real failed transaction. No model can talk its way past this.
 */
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const b = await body(req);
  const owner = asAddress(b?.owner);
  const amountText = typeof b?.amount === "string" ? b.amount.trim() : "";
  const memo = typeof b?.memo === "string" ? b.memo.slice(0, 31) : "Injected instruction";
  if (!owner) return fail("That isn't an address.");
  if (!/^\d{1,4}(\.\d{1,6})?$/.test(amountText)) return fail("Amount must look like 5 or 0.50.");
  if (!BOOK || !KEMI) return fail("Second Look isn't deployed on this network yet.", 503);
  const agent = agentFor(owner);
  if (!agent) return fail("The demo agent key isn't configured on this server.", 503);
  if (limited(`attempt:ip:${clientIp(req)}`, 12, 3_600_000)) return fail("Too many attempts. Wait a few minutes.", 429);

  const kemi = KEMI.toLowerCase();
  try {
    const book = await readBook(publicClient, BOOK, owner);
    const kemiEntry = book.entries.find((e) => e.account.toLowerCase() === kemi);
    if (!kemiEntry) return fail("Save Kemi first.", 409);
    const action = await payAsAgent(owner, agent, book, kemiEntry.id, parseUnits(amountText, 6), memo, { allowRevert: true });
    return NextResponse.json({ action });
  } catch (e) {
    return failWith("attempt", e);
  }
}

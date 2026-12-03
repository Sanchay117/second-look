import { NextResponse } from "next/server";
import { cardParams } from "@aevum-kit/aevum";
import { BOOK } from "@/lib/env";
import { isSampleSlug, sampleCard } from "@/lib/server/cards";
import { fail, failWith } from "@/lib/server/http";

/**
 * GET /api/card?who=kemi|ravi: a sample payee's card, signed with their own key, plus the link they
 * would send you. Saving it with `addPayeeWithCard` confirms the entry at once.
 */
export const runtime = "nodejs";

export async function GET(req: Request) {
  const who = new URL(req.url).searchParams.get("who");
  if (!isSampleSlug(who)) return fail("Ask for kemi or ravi.");
  if (!BOOK) return fail("Second Look isn't deployed on this network yet.", 503);
  try {
    const card = await sampleCard(who);
    if (!card) return fail("This sample payee's key isn't configured on this server.", 503);
    return NextResponse.json(
      { account: card.account, name: card.name, deadline: card.deadline.toString(), signature: card.signature, link: `/card?${cardParams(card)}` },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (e) {
    return failWith("card", e);
  }
}

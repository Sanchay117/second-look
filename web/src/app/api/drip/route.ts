import { NextResponse } from "next/server";
import { parseEther, parseUnits } from "viem";
import { erc20Abi, TUSD8_ADDRESS } from "@aevum-kit/aevum";
import { BOOK } from "@/lib/env";
import { ensureFloat, publicClient, relayer, send, sendValue, tusd8Of } from "@/lib/server/chain";
import { asAddress, body, fail, failWith } from "@/lib/server/http";
import { clientIp, limited } from "@/lib/server/limits";

/**
 * POST /api/drip { owner } funds a new demo book once: a little tQDAY for gas and 3 tUSD8 to pay with.
 * Testnet tokens only. The demo key that receives them lives in the visitor's browser.
 */
export const runtime = "nodejs";
export const maxDuration = 60;

const GAS = parseEther("0.02");
const MIN_GAS = parseEther("0.004");
const USD = parseUnits("3", 6);
const MIN_USD = parseUnits("2", 6);

export async function POST(req: Request) {
  const b = await body(req);
  const owner = asAddress(b?.owner);
  if (!owner) return fail("That isn't an address.");
  if (!BOOK) return fail("Second Look isn't deployed on this network yet.", 503);
  const r = relayer();
  if (!r) return fail("Demo funding is off on this server.", 503);
  if (limited(`drip:ip:${clientIp(req)}`, 6, 3_600_000)) return fail("That's six demo books from you this hour. Try again later, or reuse this one.", 429);
  if (limited(`drip:owner:${owner}`, 3, 86_400_000)) return fail("This demo book was already funded today.", 429);

  try {
    const [native, usd] = await Promise.all([publicClient.getBalance({ address: owner }), tusd8Of(owner)]);
    const sent: { label: string; hash: string }[] = [];
    if (native < MIN_GAS) sent.push({ label: "0.02 tQDAY for gas", hash: await sendValue(r, owner, GAS) });
    if (usd < MIN_USD) {
      await ensureFloat(USD);
      const tx = await send(r, { address: TUSD8_ADDRESS, abi: erc20Abi, functionName: "transfer", args: [owner, USD] });
      sent.push({ label: "3 tUSD8 to pay with", hash: tx.hash });
    }
    return NextResponse.json({ sent });
  } catch (e) {
    return failWith("drip", e);
  }
}

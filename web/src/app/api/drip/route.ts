import { NextResponse } from "next/server";
import { parseEther } from "viem";
import { erc20Abi, TUSD8_ADDRESS } from "@aevum-kit/aevum";
import { AMOUNTS, tusd8Units } from "@/lib/amounts";
import { BOOK } from "@/lib/env";
import { ensureFloat, publicClient, relayer, send, sendValue, tusd8Of } from "@/lib/server/chain";
import { asAddress, body, fail, failWith } from "@/lib/server/http";
import { clientIp, hitsIn, limited } from "@/lib/server/limits";

/**
 * POST /api/drip { owner } funds a new demo book once: a little tQDAY for gas and 0.30 tUSD8 to pay with.
 * Testnet tokens only. The demo key that receives them lives in the visitor's browser.
 * A full run of the demo uses well under 0.001 tQDAY of gas at Aevum's 1 gwei; 0.02 also covers a
 * local fork, where anvil prices gas at about 38 gwei.
 */
export const runtime = "nodejs";
export const maxDuration = 60;

const GAS = parseEther("0.02");
/** Below this a book gets gas again; the /try page reopens its funding step at the same line. */
const MIN_GAS = parseEther("0.01");
const USD = tusd8Units(AMOUNTS.drip);
const MIN_USD = tusd8Units(AMOUNTS.dripBelow);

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
    // tUSD8 is scarce (the faucet gives 1 a day), so a book gets it once a day; gas can be topped up again.
    const usdKey = `drip:usd:${owner}`;
    if (usd < MIN_USD && hitsIn(usdKey, 86_400_000) === 0) {
      await ensureFloat(USD);
      const tx = await send(r, { address: TUSD8_ADDRESS, abi: erc20Abi, functionName: "transfer", args: [owner, USD] });
      limited(usdKey, 1, 86_400_000);
      sent.push({ label: `${AMOUNTS.drip} tUSD8 to pay with`, hash: tx.hash });
    }
    return NextResponse.json({ sent });
  } catch (e) {
    return failWith("drip", e);
  }
}

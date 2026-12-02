import { NextResponse } from "next/server";
import { erc20Abi, makeLookAlike, secondLookAbi, TUSD8_ADDRESS } from "@aevum-kit/aevum";
import { BOOK, KEMI } from "@/lib/env";
import { ensureGas, poisoner, publicClient, send } from "@/lib/server/chain";
import { asAddress, body, fail, failWith } from "@/lib/server/http";
import { clientIp, limited } from "@/lib/server/limits";

/**
 * POST /api/poison { owner }: we play the scammer. The poisoner calls tUSD8's transferFrom(owner, lookAlike, 0).
 * tUSD8, like USDC and USDT on Ethereum, lets anyone move zero tokens out of any wallet, so this puts a
 * "you paid 0xE4bd…B722" line in the owner's history that they never sent. No money moves.
 *
 * Only for demo books that already saved Kemi, so this route can't be pointed at strangers.
 */
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const b = await body(req);
  const owner = asAddress(b?.owner);
  if (!owner) return fail("That isn't an address.");
  if (!BOOK || !KEMI) return fail("Second Look isn't deployed on this network yet.", 503);
  const p = poisoner();
  if (!p) return fail("The poisoner's demo key isn't configured on this server.", 503);
  if (limited(`poison:ip:${clientIp(req)}`, 10, 3_600_000) || limited(`poison:owner:${owner}`, 4, 3_600_000)) {
    return fail("The poisoner has done enough for now. Wait a few minutes.", 429);
  }

  try {
    const [saved] = await publicClient.readContract({ address: BOOK, abi: secondLookAbi, functionName: "idOf", args: [owner, KEMI] });
    if (!saved) return fail("Save Kemi first: the poisoner goes after people you've paid.", 409);
    const lookAlike = makeLookAlike(KEMI);
    await ensureGas(p);
    const tx = await send(p, { address: TUSD8_ADDRESS, abi: erc20Abi, functionName: "transferFrom", args: [owner, lookAlike, 0n] });
    return NextResponse.json({ hash: tx.hash, lookAlike, poisoner: p.address });
  } catch (e) {
    return failWith("poison", e);
  }
}

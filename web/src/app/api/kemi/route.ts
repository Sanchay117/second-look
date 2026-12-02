import { NextResponse } from "next/server";
import { secondLookAbi } from "@aevum-kit/aevum";
import { BOOK } from "@/lib/env";
import { ensureGas, kemi, publicClient, send } from "@/lib/server/chain";
import { asAddress, body, fail, failWith } from "@/lib/server/http";
import { clientIp, limited } from "@/lib/server/limits";

/**
 * POST /api/kemi { owner }: Kemi, the sample payee, confirms her entry in `owner`'s book from her own
 * address. That is the payee-side check: it lifts the 24-hour wait for a new payee at once.
 */
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const b = await body(req);
  const owner = asAddress(b?.owner);
  if (!owner) return fail("That isn't an address.");
  if (!BOOK) return fail("Second Look isn't deployed on this network yet.", 503);
  const k = kemi();
  if (!k) return fail("Kemi's demo key isn't configured on this server.", 503);
  if (limited(`kemi:ip:${clientIp(req)}`, 20, 3_600_000)) return fail("Too many requests. Wait a few minutes.", 429);

  try {
    const [saved, id] = await publicClient.readContract({ address: BOOK, abi: secondLookAbi, functionName: "idOf", args: [owner, k.address] });
    if (!saved) return fail("Kemi isn't in this book yet. Save her first.", 409);
    const entry = await publicClient.readContract({ address: BOOK, abi: secondLookAbi, functionName: "payee", args: [owner, id] });
    if (entry.confirmed) return NextResponse.json({ already: true });
    await ensureGas(k);
    const tx = await send(k, { address: BOOK, abi: secondLookAbi, functionName: "confirm", args: [owner, id] });
    return NextResponse.json({ hash: tx.hash, from: k.address });
  } catch (e) {
    return failWith("kemi", e);
  }
}

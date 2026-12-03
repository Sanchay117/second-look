import { NextResponse } from "next/server";
import { isHex, type Hex } from "viem";
import { secondLookAbi } from "@aevum-kit/aevum";
import { BOOK } from "@/lib/env";
import { refusalOf } from "@/lib/errors";
import { relayer, send } from "@/lib/server/chain";
import { asAddress, body, fail, failWith } from "@/lib/server/http";
import { clientIp, limited } from "@/lib/server/limits";

/**
 * POST /api/relay { owner, ids, amounts, memo, salt, validAfter, validBefore, signature }
 *
 * Gasless payroll: the owner signed one tUSD8 `ReceiveWithAuthorization` for the total, bound to every
 * payee's address and amount (`batchAuthorizationNonce`). The relayer only pays the gas to submit
 * `payManyWithAuthorization`. It can't change who gets paid or how much: the signature wouldn't match.
 */
export const runtime = "nodejs";
export const maxDuration = 60;

const uint = (v: unknown): bigint | undefined => (typeof v === "string" && /^\d{1,30}$/.test(v) ? BigInt(v) : undefined);
const bytes32 = (v: unknown): Hex | undefined => (typeof v === "string" && isHex(v) && v.length === 66 ? (v as Hex) : undefined);

export async function POST(req: Request) {
  const b = await body(req);
  const owner = asAddress(b?.owner);
  const ids = Array.isArray(b?.ids) ? b.ids.map(uint) : [];
  const amounts = Array.isArray(b?.amounts) ? b.amounts.map(uint) : [];
  const memo = bytes32(b?.memo);
  const salt = bytes32(b?.salt);
  const validAfter = uint(b?.validAfter);
  const validBefore = uint(b?.validBefore);
  const signature = typeof b?.signature === "string" && isHex(b.signature) && b.signature.length === 132 ? (b.signature as Hex) : undefined;

  if (!owner) return fail("That isn't an address.");
  if (!ids.length || ids.length > 8 || ids.length !== amounts.length || ids.some((x) => x === undefined) || amounts.some((x) => x === undefined)) {
    return fail("Send 1 to 8 payee ids, each with an amount in base units.");
  }
  if (!memo || !salt || validAfter === undefined || validBefore === undefined || !signature) return fail("The signed authorization is incomplete.");
  if (!BOOK) return fail("Second Look isn't deployed on this network yet.", 503);
  const r = relayer();
  if (!r) return fail("The demo relayer is off on this server.", 503);
  if (limited(`relay:ip:${clientIp(req)}`, 12, 3_600_000) || limited(`relay:owner:${owner}`, 6, 3_600_000)) {
    return fail("That's a lot of relayed payments. Wait a few minutes.", 429);
  }

  try {
    const tx = await send(r, {
      address: BOOK,
      abi: secondLookAbi,
      functionName: "payManyWithAuthorization",
      args: [owner, ids as bigint[], amounts as bigint[], memo, { salt, validAfter, validBefore, signature }],
    });
    return NextResponse.json({ hash: tx.hash, relayer: r.address });
  } catch (e) {
    const refusal = refusalOf(e);
    if (refusal) return fail(refusal.message, 409);
    return failWith("relay", e);
  }
}

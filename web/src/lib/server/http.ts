import "server-only";
import { NextResponse } from "next/server";
import { getAddress, isAddress, type Address } from "viem";
import { explain } from "@/lib/errors";

export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function body(req: Request): Promise<Record<string, unknown> | undefined> {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? (b as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

export const asAddress = (v: unknown): Address | undefined => (typeof v === "string" && isAddress(v) ? getAddress(v) : undefined);

/** A server error as a reply: plain words to the visitor, the details in the server log. */
export function failWith(where: string, e: unknown, status = 500) {
  console.error(`[${where}]`, e);
  if (/insufficient funds/i.test(String((e as Error)?.message))) return fail("The demo's gas wallet is empty. We top it up by hand; try again later.", 503);
  return fail(explain(e), status);
}

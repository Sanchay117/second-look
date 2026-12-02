import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { BOOK } from "@/lib/env";
import { agentEnabled, runAgent } from "@/lib/server/agent";
import { agentFor } from "@/lib/server/chain";
import { asAddress, body, fail, failWith } from "@/lib/server/http";
import { clientIp, limited } from "@/lib/server/limits";

/**
 * GET  /api/agent?owner=0x…   the demo agent's address for this book (to grant it a key), and whether the agent is on.
 * POST /api/agent { owner, message }   asks the agent (Claude) to act on the book.
 */
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: Request) {
  const owner = asAddress(new URL(req.url).searchParams.get("owner"));
  if (!owner) return fail("That isn't an address.");
  const agent = agentFor(owner);
  return NextResponse.json({ agent: agent?.address ?? null, enabled: Boolean(agent) && agentEnabled() });
}

export async function POST(req: Request) {
  const b = await body(req);
  const owner = asAddress(b?.owner);
  const message = typeof b?.message === "string" ? b.message.trim() : "";
  if (!owner) return fail("That isn't an address.");
  if (!message || message.length > 1200) return fail("Write a request of up to 1,200 characters.");
  if (!BOOK) return fail("Second Look isn't deployed on this network yet.", 503);
  const agent = agentFor(owner);
  if (!agent || !agentEnabled()) return fail("The demo agent is off on this server. Every other step still works.", 503);
  if (limited(`agent:ip:${clientIp(req)}`, 20, 3_600_000) || limited(`agent:owner:${owner}`, 12, 3_600_000)) {
    return fail("The agent has had a lot of requests from you. Wait a few minutes.", 429);
  }

  try {
    const out = await runAgent(owner, agent, message);
    return NextResponse.json(out);
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return fail("The model is busy. Try again in a minute.", 503);
    if (e instanceof Anthropic.AuthenticationError) return failWith("agent", e, 503);
    if (e instanceof Anthropic.APIError) return fail(`The model call failed (${e.status ?? "network"}). Try again.`, 502);
    return failWith("agent", e);
  }
}

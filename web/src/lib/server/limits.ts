import "server-only";

/**
 * In-memory rate limits. Each server instance keeps its own copy, which is enough to stop casual abuse
 * of a testnet demo. Every limit here guards gas or model spend, never safety: safety lives in the contract.
 */
const hits = new Map<string, number[]>();

export function limited(bucket: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(bucket) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(bucket, recent);
  if (hits.size > 20_000) {
    for (const [k, times] of hits) if (times.every((t) => now - t >= 3_600_000)) hits.delete(k);
  }
  return recent.length > max;
}

/** How many hits `bucket` has had in the window, without adding one. */
export function hitsIn(bucket: string, windowMs: number): number {
  const now = Date.now();
  return (hits.get(bucket) ?? []).filter((t) => now - t < windowMs).length;
}

/**
 * The caller's IP. Clients can write any X-Forwarded-For they like, so never trust its first entry.
 * Set TRUSTED_IP_HEADER to the header your host sets itself (Vercel: x-vercel-forwarded-for).
 * (From the Aevum Starter Kit's relayer, MIT, PQA Labs.)
 */
export function clientIp(req: Request): string {
  const trusted = process.env.TRUSTED_IP_HEADER?.trim().toLowerCase();
  if (trusted) return req.headers.get(trusted)?.split(",")[0]?.trim() || "unknown";
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",").at(-1)?.trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

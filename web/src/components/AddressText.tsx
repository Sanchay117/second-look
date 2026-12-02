import { getAddress } from "viem";
import { matchLengths } from "@aevum-kit/aevum";

interface Props {
  address: string;
  /** Compare against this address: the shared ends read as normal, the differing middle is marked. */
  against?: string;
  /** "full": every character, in groups of four. "short": 0xE4bd…B722, the way most wallets show it. */
  mode?: "full" | "short";
  className?: string;
}

/** An address in the data face. With `against`, it shows exactly where a look-alike stops matching. */
export function AddressText({ address, against, mode = "full", className }: Props) {
  const a = getAddress(address);
  if (mode === "short") {
    return (
      <span className={`addr addr-short${className ? ` ${className}` : ""}`} title={a}>
        {a.slice(0, 6)}
        <span className="addr-ellipsis">…</span>
        {a.slice(-4)}
      </span>
    );
  }
  const body = a.slice(2);
  const m = against ? matchLengths(a, against) : undefined;
  const lead = m && m.leading < 40 ? m.leading : 40;
  const trail = m && m.leading < 40 ? m.trailing : 0;
  // Groups of four that never break inside, so a wrapped address still reads group by group.
  const groups = Array.from({ length: 10 }, (_, g) => (
    <span key={g} className={g === 0 ? "addr-group" : "addr-group addr-gap"}>
      {g === 0 ? <span className="addr-prefix">0x</span> : null}
      {[...body.slice(g * 4, g * 4 + 4)].map((ch, j) => {
        const i = g * 4 + j;
        const differs = Boolean(m) && i >= lead && i < 40 - trail;
        return (
          <span key={j} className={differs ? "addr-diff" : undefined}>
            {ch}
          </span>
        );
      })}
    </span>
  ));
  return (
    <span className={`addr${className ? ` ${className}` : ""}`} aria-label={a}>
      {groups}
    </span>
  );
}

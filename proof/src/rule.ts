/**
 * The look-alike rule, the same arithmetic as SecondLook.isLookAlike / matchLengths.
 * Addresses are compared as 160-bit numbers, so letter case never matters.
 */

/** Leading and trailing hex characters (after 0x) that two addresses share. 40/40 if equal. */
export function matchLengths(a: string, b: string): { leading: number; trailing: number } {
  const x = BigInt(a) ^ BigInt(b);
  if (x === 0n) return { leading: 40, trailing: 40 };
  let leading = 0;
  while (((x >> BigInt(156 - 4 * leading)) & 0xfn) === 0n) leading++;
  let trailing = 0;
  while (((x >> BigInt(4 * trailing)) & 0xfn) === 0n) trailing++;
  return { leading, trailing };
}

/** The pre-registered rule: different addresses sharing at least `lead` leading and `trail` trailing characters. */
export function isLookAlike(a: string, b: string, lead = 3, trail = 3): boolean {
  if (BigInt(a) === BigInt(b)) return false;
  const m = matchLengths(a, b);
  return m.leading >= lead && m.trailing >= trail;
}

/** Variants reported for context only. The contract rule is `first3last3`. */
export const SENSITIVITY: Record<string, (m: { leading: number; trailing: number }) => boolean> = {
  first2last2: (m) => m.leading >= 2 && m.trailing >= 2,
  first3last3: (m) => m.leading >= 3 && m.trailing >= 3,
  first4last4: (m) => m.leading >= 4 && m.trailing >= 4,
  first5last5: (m) => m.leading >= 5 && m.trailing >= 5,
  last4only: (m) => m.trailing >= 4,
  first4only: (m) => m.leading >= 4,
};

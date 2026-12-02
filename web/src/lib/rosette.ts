import { hexToBytes, keccak256, type Hex } from "viem";

/**
 * Lathe work, the way banknote engravers did it: bands of interlaced waves turned around a centre.
 * Every parameter comes from keccak256 of the WHOLE address, so two addresses that share their first
 * and last characters still get unrelated rosettes. The text can be forged at a glance; this can't.
 */
export interface Band {
  radius: number;
  amp: number;
  lobes: number;
  strands: number;
  mod: number;
  modAmp: number;
  phase: number;
  twist: number;
}

// Each band's centre, the most it may swing either way (so bands interlace but stay inside the border),
// and the lobe counts it chooses from. Wide swings and few strands read as engraving, not as rings.
const BANDS = [
  { radius: 0.3, room: 0.2, lobes: [5, 6, 7, 8, 9, 10, 11] },
  { radius: 0.56, room: 0.18, lobes: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17] },
  { radius: 0.78, room: 0.15, lobes: [12, 14, 15, 16, 18, 20, 21, 22, 24, 26] },
];

export function bandsFor(address: string): Band[] {
  const b = hexToBytes(keccak256(address.toLowerCase() as Hex));
  return BANDS.map(({ radius, room, lobes }, k) => {
    const o = k * 9;
    const modAmp = 0.15 + (b[o + 4] / 255) * 0.5;
    const swing = room * (0.45 + (b[o + 2] / 255) * 0.55);
    return {
      radius,
      amp: swing / (1 + modAmp),
      lobes: lobes[b[o] % lobes.length],
      strands: 3 + (b[o + 1] % 4),
      mod: 1 + (b[o + 3] % 4),
      modAmp,
      phase: (b[o + 5] / 255) * Math.PI * 2,
      twist: (b[o + 6] / 255) * Math.PI * 2,
    };
  });
}

/** SVG path data for each strand of each band, in a 0..size box. `detail` trades smoothness for size. */
export function rosettePaths(address: string, size = 200, detail: "low" | "high" = "high"): string[][] {
  const R = size / 2;
  const c = size / 2;
  return bandsFor(address).map((band) => {
    const strands = detail === "low" ? Math.min(band.strands, 4) : band.strands;
    const steps = band.lobes * (detail === "low" ? 6 : 14);
    const out: string[] = [];
    for (let j = 0; j < strands; j++) {
      const shift = (Math.PI * 2 * j) / strands;
      let d = "";
      for (let i = 0; i <= steps; i++) {
        const t = (Math.PI * 2 * i) / steps;
        const wave = Math.sin(band.lobes * t + band.phase + shift) * (1 + band.modAmp * Math.sin(band.mod * t + band.twist));
        const r = R * (band.radius + band.amp * wave);
        const x = c + r * Math.cos(t);
        const y = c + r * Math.sin(t);
        d += `${i === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`;
      }
      out.push(`${d}Z`);
    }
    return out;
  });
}

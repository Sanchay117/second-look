#!/usr/bin/env node
// Writes web/public/paper.svg: a tile of rag paper with the short red and blue fibres that
// security paper carries, plus a faint grain. Seeded, so the tile is the same on every build.
//
//   node tools/make-paper.mjs
import { writeFileSync } from "node:fs";

let seed = 1864;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const W = 360;
const fibres = [];
for (let i = 0; i < 46; i++) {
  const x = rand() * W;
  const y = rand() * W;
  const len = 7 + rand() * 13;
  const angle = rand() * Math.PI * 2;
  const bend = (rand() - 0.5) * 9;
  const x2 = x + Math.cos(angle) * len;
  const y2 = y + Math.sin(angle) * len;
  const cx = (x + x2) / 2 + Math.cos(angle + Math.PI / 2) * bend;
  const cy = (y + y2) / 2 + Math.sin(angle + Math.PI / 2) * bend;
  const colour = rand() < 0.5 ? "#C0463E" : "#3C5DA6";
  const opacity = (0.22 + rand() * 0.3).toFixed(2);
  const width = (0.45 + rand() * 0.5).toFixed(2);
  fibres.push(
    `<path d="M${x.toFixed(1)} ${y.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="${colour}" stroke-opacity="${opacity}" stroke-width="${width}" fill="none" stroke-linecap="round"/>`,
  );
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}">
<filter id="g"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0.11  0 0 0 0 0.14  0 0 0 0 0.2  0 0 0 0.06 0"/></filter>
<rect width="100%" height="100%" filter="url(#g)"/>
${fibres.join("\n")}
</svg>
`;
writeFileSync(new URL("../web/public/paper.svg", import.meta.url), svg);
console.log(`wrote web/public/paper.svg (${fibres.length} fibres)`);

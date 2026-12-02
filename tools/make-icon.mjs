#!/usr/bin/env node
// Writes web/src/app/icon.svg: the site's mark, the rosette of "Second Look" itself, drawn heavier
// so it still reads at favicon size.
//
//   node tools/make-icon.mjs
import { writeFileSync } from "node:fs";
import { rosettePaths } from "../web/src/lib/rosette.ts";

const MARK_SEED = "0x5365636f6e64204c6f6f6b"; // web/src/lib/mark.ts
const paths = rosettePaths(MARK_SEED, 200, "low")
  .flat()
  .map((d) => `<path d="${d}"/>`)
  .join("");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><circle cx="100" cy="100" r="99" fill="#ecebe0"/><g fill="none" stroke="#2b4a8b" stroke-width="4.5" stroke-linejoin="round">${paths}<circle cx="100" cy="100" r="95"/></g></svg>
`;
writeFileSync(new URL("../web/src/app/icon.svg", import.meta.url), svg);
console.log(`wrote web/src/app/icon.svg (${(svg.length / 1024).toFixed(1)} KB)`);

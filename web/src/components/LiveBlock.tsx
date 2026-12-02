"use client";

import { useEffect, useState } from "react";
import { browserClient } from "@/lib/demo";

/** Aevum's latest block, read from the public RPC every few seconds. Proof the page talks to a live chain. */
export function LiveBlock() {
  const [block, setBlock] = useState<bigint | null>(null);
  const [down, setDown] = useState(false);
  useEffect(() => {
    let live = true;
    const tick = () =>
      browserClient
        .getBlockNumber({ cacheTime: 0 })
        .then((b) => {
          if (!live) return;
          setBlock(b);
          setDown(false);
        })
        .catch(() => live && setDown(true));
    void tick();
    const t = setInterval(tick, 3000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);
  return (
    <span aria-live="off">
      block <b className="num">{block === null ? (down ? "unreachable" : "…") : block.toLocaleString("en-US")}</b>
    </span>
  );
}

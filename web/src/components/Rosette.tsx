import { memo } from "react";
import { rosettePaths } from "@/lib/rosette";

interface Props {
  address: string;
  size?: number;
  detail?: "low" | "high";
  /** Ink: "back" (green, saved and genuine), "plate" (blue, unknown), "seal" (red, refused). */
  ink?: "back" | "plate" | "seal" | "intaglio";
  className?: string;
  title?: string;
}

/** The address's own lathe-work rosette. Decorative: the address text beside it carries the meaning. */
function RosetteImpl({ address, size = 40, detail, ink = "plate", className, title }: Props) {
  const level = detail ?? (size < 72 ? "low" : "high");
  const bands = rosettePaths(address, 200, level);
  const stroke = size < 48 ? 1.1 : size < 120 ? 0.8 : 0.6;
  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      className={`rosette ink-${ink}${className ? ` ${className}` : ""}`}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      <circle cx="100" cy="100" r="97" fill="none" strokeWidth={stroke} vectorEffect="non-scaling-stroke" />
      <circle cx="100" cy="100" r="93.5" fill="none" strokeWidth={stroke * 0.7} vectorEffect="non-scaling-stroke" strokeDasharray="1 2.2" />
      {bands.map((strands, k) => (
        <g key={k} opacity={k === 1 ? 0.95 : 0.85}>
          {strands.map((d, j) => (
            <path key={j} d={d} fill="none" strokeWidth={stroke} vectorEffect="non-scaling-stroke" />
          ))}
        </g>
      ))}
    </svg>
  );
}

export const Rosette = memo(RosetteImpl);

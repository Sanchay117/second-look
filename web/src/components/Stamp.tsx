interface Props {
  label?: string;
  sub?: string;
  /** Play the strike once when mounted. */
  strike?: boolean;
  className?: string;
}

/**
 * A teller's cancellation stamp in Treasury carmine. Used only for refusals, so the red always means
 * "the contract said no".
 */
export function Stamp({ label = "REFUSED", sub = "LOOK-ALIKE", strike = true, className }: Props) {
  return (
    <span className={`stamp${strike ? " stamp-strike" : ""}${className ? ` ${className}` : ""}`} role="img" aria-label={`${label}: ${sub}`}>
      <svg viewBox="0 0 220 110" aria-hidden="true">
        <defs>
          <filter id="stamp-ink" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="noise" />
            <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1.25" result="speckle" />
            <feComposite in="SourceGraphic" in2="speckle" operator="in" />
          </filter>
        </defs>
        <g filter="url(#stamp-ink)">
          <rect x="4" y="4" width="212" height="102" rx="51" ry="51" fill="none" strokeWidth="5" />
          <rect x="13" y="13" width="194" height="84" rx="42" ry="42" fill="none" strokeWidth="1.6" />
          <text x="110" y="64" textAnchor="middle" className="stamp-label">
            {label}
          </text>
          <text x="110" y="86" textAnchor="middle" className="stamp-sub">
            {sub}
          </text>
          <text x="110" y="34" textAnchor="middle" className="stamp-sub">
            SECOND LOOK
          </text>
        </g>
      </svg>
    </span>
  );
}

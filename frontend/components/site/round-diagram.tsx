/**
 * How a round is scored, drawn by hand.
 *
 * Deliberately not a screenshot. Google's guidelines do not allow Street View
 * imagery to be captured and shown outside its own viewer, so the picture on
 * the home page has to be our own.
 */
export function RoundDiagram({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 640 400"
      role="img"
      aria-label="A simple map with a red guess pin and a green pin for the real spot, joined by a dashed line marked 500 metres."
      className={className}
    >
      <rect width="640" height="400" className="fill-muted" />
      <path
        d="M0 332q90-26 190-8t230-6 220 4v78H0Z"
        className="fill-toronto-sky/35"
      />
      <path
        d="M452 34h92v70h-92zM76 196h74v58H76z"
        className="fill-success/20"
      />
      <g className="stroke-card" fill="none">
        <path
          d="M0 118h640M0 276q320-24 640 0M182 0v312M408 0v312"
          strokeWidth="16"
        />
        <path
          d="M0 50h640M0 186h640M56 0v300M292 0v308M566 0v300"
          strokeWidth="8"
        />
      </g>
      {/* A streetcar line. */}
      <path
        d="M0 118h640"
        fill="none"
        strokeWidth="2.5"
        strokeDasharray="10 5"
        className="stroke-primary/60"
      />
      <path
        d="M214 214 432 146"
        strokeWidth="3"
        strokeDasharray="3 8"
        strokeLinecap="round"
        className="stroke-foreground"
      />
      <Pin x={214} y={214} className="fill-toronto-red" />
      <Pin x={432} y={146} className="fill-success" />
      <g textAnchor="middle" className="fill-foreground text-[17px] font-semibold">
        <rect
          x="284"
          y="166"
          width="78"
          height="30"
          rx="15"
          className="fill-card stroke-border"
        />
        <text x="323" y="187">
          500 m
        </text>
        <text x="214" y="240">
          Your guess
        </text>
        <text x="432" y="82">
          The real spot
        </text>
      </g>
    </svg>
  );
}

function Pin({ x, y, className }: { x: number; y: number; className: string }) {
  return (
    <g transform={`translate(${x - 19.5} ${y - 52}) scale(1.3)`}>
      <path
        d="M15 0C7 0 .5 6.4.5 14.3.5 24.6 15 40 15 40s14.5-15.4 14.5-25.7C29.5 6.4 23 0 15 0Z"
        className={className}
      />
      <circle cx="15" cy="14.3" r="5.4" className="fill-card" />
    </g>
  );
}

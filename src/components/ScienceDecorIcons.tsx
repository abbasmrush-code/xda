export function AtomEmblem({ className = 'h-12 w-12' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 80 80"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="40" cy="40" r="6" fill="#0d6b7c" />
      <ellipse
        cx="40"
        cy="40"
        rx="30"
        ry="11"
        stroke="#0d6b7c"
        strokeWidth="2.5"
      />
      <ellipse
        cx="40"
        cy="40"
        rx="30"
        ry="11"
        transform="rotate(60 40 40)"
        stroke="#0d6b7c"
        strokeWidth="2.5"
      />
      <ellipse
        cx="40"
        cy="40"
        rx="30"
        ry="11"
        transform="rotate(-60 40 40)"
        stroke="#0d6b7c"
        strokeWidth="2.5"
      />
      <circle cx="70" cy="40" r="2.8" fill="#d9a423" />
      <circle cx="25" cy="14" r="2.8" fill="#d9a423" />
    </svg>
  );
}

export function MicroscopeEmblem({ className = 'h-14 w-14' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 84 90"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Base */}
      <rect x="16" y="76" width="52" height="8" rx="4" fill="#0b6575" />
      {/* Stand Arm */}
      <path
        d="M52 76C64 68 68 48 54 34"
        stroke="#0b6575"
        strokeWidth="6"
        strokeLinecap="round"
      />
      {/* Stage */}
      <rect x="24" y="54" width="30" height="5" rx="2.5" fill="#d9a423" />
      {/* Pivot knob */}
      <circle cx="58" cy="52" r="5" fill="#d9a423" stroke="#0b6575" strokeWidth="2" />
      {/* Tube */}
      <g transform="rotate(-24 38 30)">
        <rect x="31" y="10" width="13" height="36" rx="3" fill="#0b6575" />
        <rect x="33" y="4" width="9" height="8" rx="2" fill="#d9a423" />
        <rect x="33" y="46" width="9" height="6" rx="1.5" fill="#2c8a98" />
      </g>
      {/* Small leaf accent */}
      <path
        d="M18 68C10 64 10 52 22 49C25 58 24 66 18 68Z"
        fill="#6b9e3f"
      />
    </svg>
  );
}

export function BottomScienceDivider() {
  return (
    <div
      className="flex items-center justify-center gap-2 pt-2"
      aria-hidden="true"
    >
      <span className="h-[3px] flex-1 rounded-full bg-gradient-to-l from-[#d9a423] via-[#0d6b7c] to-transparent" />
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#d9a423] text-white shadow-sm">
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor">
          <path d="M12 3c-2.5 3-4 6.2-4 9a4 4 0 0 0 8 0c0-2.8-1.5-6-4-9zm-1 14v4h2v-4h-2z" />
        </svg>
      </span>
      <span className="flex gap-1">
        <span className="h-1.5 w-1.5 rounded-full bg-[#0d6b7c]" />
        <span className="h-1.5 w-1.5 rounded-full bg-[#d9a423]" />
        <span className="h-1.5 w-1.5 rounded-full bg-[#0d6b7c]" />
      </span>
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0d6b7c] text-white shadow-sm">
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="flex gap-1">
        <span className="h-1.5 w-1.5 rounded-full bg-[#0d6b7c]" />
        <span className="h-1.5 w-1.5 rounded-full bg-[#d9a423]" />
        <span className="h-1.5 w-1.5 rounded-full bg-[#0d6b7c]" />
      </span>
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#d9a423] text-white shadow-sm">
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor">
          <path d="M12 2a3 3 0 0 1 2.7 4.3A3 3 0 0 1 18.8 10a3 3 0 0 1-2.1 5.1A3 3 0 0 1 12 19a3 3 0 0 1-4.7-3.9A3 3 0 0 1 5.2 10a3 3 0 0 1 4.1-3.7A3 3 0 0 1 12 2zm0 6.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" />
        </svg>
      </span>
      <span className="h-[3px] flex-1 rounded-full bg-gradient-to-r from-[#d9a423] via-[#0d6b7c] to-transparent" />
    </div>
  );
}

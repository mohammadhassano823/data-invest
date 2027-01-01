const NAVY = '#071B3D';
const GOLD = '#FFC34D';

/** The DataNexaPro mark: three towers and a rising gold curve. `onLight` = navy towers for light backgrounds. */
export function LogoMark({ size = 34, onLight = false }: { size?: number; onLight?: boolean }) {
  const bar = onLight ? NAVY : '#FFFFFF';
  return (
    <svg height={size} width={(size * 208) / 150} viewBox="-4 14 208 150" aria-hidden="true">
      <g fill="none" stroke={bar} strokeWidth="10" strokeLinejoin="miter" strokeMiterlimit="6">
        <polyline points="20,132 20,96 44,82 44,132" />
        <polyline points="64,132 64,58 112,22 112,132" />
        <polyline points="132,132 132,62 168,84 168,132" />
      </g>
      <polygon points="74,66 102,45 102,66" fill={GOLD} />
      <g fill={bar}>
        <rect x="74" y="76" width="28" height="9" rx="2.5" />
        <rect x="74" y="90" width="28" height="9" rx="2.5" />
        <rect x="74" y="104" width="28" height="9" rx="2.5" />
      </g>
      <g fill={GOLD}><circle cx="79" cy="80.5" r="1.8" /><circle cx="79" cy="94.5" r="1.8" /><circle cx="79" cy="108.5" r="1.8" /></g>
      <path d="M0 158 C44 130 118 114 198 100 C152 140 72 156 0 158 Z" fill={GOLD} />
    </svg>
  );
}

export default function Logo({ size = 34, dark = false }: { size?: number; dark?: boolean }) {
  return (
    <span className="logo" style={{ color: dark ? NAVY : '#fff' }}>
      <LogoMark size={size} onLight={dark} />
      <span style={{ fontSize: size * 0.72 }}>Data<span style={{ color: GOLD }}>Nexa</span>Pro</span>
    </span>
  );
}

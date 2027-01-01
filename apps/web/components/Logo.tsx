export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden="true">
      <rect x="2" y="19" width="7" height="13" rx="1.5" fill="#FFC34D" />
      <rect x="12" y="11" width="7" height="21" rx="1.5" fill="#FFC34D" />
      <rect x="22" y="3" width="7" height="29" rx="1.5" fill="#FFC34D" />
      <path d="M2 14l9-6 8 3 11-9" stroke="#FFC34D" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export default function Logo({ size = 34, dark = false }: { size?: number; dark?: boolean }) {
  return (
    <span className="logo" style={{ color: dark ? '#071B3D' : '#fff' }}>
      <LogoMark size={size} />
      <span style={{ fontSize: size * 0.72 }}>DataNexaPro</span>
    </span>
  );
}

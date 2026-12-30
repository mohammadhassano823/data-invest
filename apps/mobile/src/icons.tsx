import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName = 'home' | 'plans' | 'wallet' | 'activity' | 'profile' | 'deposit' | 'withdraw' | 'invest' | 'bell';

/** Simple line icons, the same style as the design preview. */
export function Icon({ name, size = 24, color = '#536A8A' }: { name: IconName; size?: number; color?: string }) {
  const p = { stroke: color, strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'home' ? <Path {...p} d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V11z" /> : null}
      {name === 'plans' ? <><Rect {...p} x="3" y="3" width="18" height="18" rx="2" /><Path {...p} d="M3 9h18M9 21V9" /></> : null}
      {name === 'wallet' ? <><Rect {...p} x="3" y="6" width="18" height="14" rx="2" /><Path {...p} d="M3 10h18M16 15h2" /></> : null}
      {name === 'activity' ? <><Circle {...p} cx="12" cy="12" r="9" /><Path {...p} d="M12 7v5l3 2" /></> : null}
      {name === 'profile' ? <><Circle {...p} cx="12" cy="8" r="4" /><Path {...p} d="M4 21c1-4 4-6 8-6s7 2 8 6" /></> : null}
      {name === 'deposit' ? <Path {...p} d="M12 4v12m0 0l-5-5m5 5l5-5M4 20h16" /> : null}
      {name === 'withdraw' ? <Path {...p} d="M12 16V4m0 0L7 9m5-5l5 5M4 20h16" /> : null}
      {name === 'invest' ? <><Rect {...p} x="3" y="3" width="18" height="18" rx="2" /><Path {...p} d="M7 15l3-4 3 2 4-6" /></> : null}
      {name === 'bell' ? <Path {...p} d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8zM10 20a2 2 0 0 0 4 0" /> : null}
    </Svg>
  );
}

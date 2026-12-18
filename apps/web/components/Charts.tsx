/** Simple SVG charts for the design preview (real data comes from the API later). */

export function AreaChart({ labels, values, ticks }: { labels: string[]; values: number[]; ticks: number[] }) {
  const W = 520, H = 230, L = 34, R = 12, T = 12, B = 30;
  const max = Math.max(...ticks);
  const x = (i: number) => L + (i * (W - L - R)) / (values.length - 1);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(' ');
  const area = `${line} L${x(values.length - 1)},${H - B} L${x(0)},${H - B} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Investment overview chart">
      <defs>
        <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#55A9F5" stopOpacity="0.28" />
          <stop offset="1" stopColor="#55A9F5" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e8edf7" />
          <text x={L - 8} y={y(t) + 4} fontSize="10" fill="#536A8A" textAnchor="end">{t}</text>
        </g>
      ))}
      <path d={area} fill="url(#areaFill)" />
      <path d={line} fill="none" stroke="#168BFF" strokeWidth="2.5" strokeLinejoin="round" />
      {values.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r="3.5" fill="#fff" stroke="#168BFF" strokeWidth="2" />
      ))}
      {labels.map((l, i) => (
        <text key={l} x={x(i)} y={H - 8} fontSize="10" fill="#536A8A" textAnchor="middle">{l}</text>
      ))}
    </svg>
  );
}

export function GroupedBars({
  labels, series, colors, max,
}: { labels: string[]; series: number[][]; colors: string[]; max: number }) {
  const W = 520, H = 220, L = 28, B = 28, T = 10;
  const groupW = (W - L) / labels.length;
  const barW = Math.min(22, groupW / (series.length + 1));
  const ticks = [0, max / 2, max];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Bar chart">
      {ticks.map((t) => {
        const yy = T + (1 - t / max) * (H - T - B);
        return (
          <g key={t}>
            <line x1={L} x2={W} y1={yy} y2={yy} stroke="#e8edf7" />
            <text x={L - 6} y={yy + 4} fontSize="10" fill="#536A8A" textAnchor="end">{t}</text>
          </g>
        );
      })}
      {labels.map((lb, gi) => {
        const gx = L + gi * groupW + groupW / 2 - (series.length * barW + (series.length - 1) * 4) / 2;
        return (
          <g key={lb}>
            {series.map((s, si) => {
              const h = ((s[gi] ?? 0) / max) * (H - T - B);
              return <rect key={si} x={gx + si * (barW + 4)} y={H - B - h} width={barW} height={h} rx="3" fill={colors[si]} />;
            })}
            <text x={L + gi * groupW + groupW / 2} y={H - 8} fontSize="10" fill="#536A8A" textAnchor="middle">{lb}</text>
          </g>
        );
      })}
    </svg>
  );
}

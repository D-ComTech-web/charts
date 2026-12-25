/**
 * Deterministic decorative chart art for the landing page.
 * Every series is generated locally so illustrations never imply live quotes.
 */

interface Candle {
  o: number;
  c: number;
  h: number;
  l: number;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function makeCandles(count: number, seed: number): Candle[] {
  let state = seed;
  const rand = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  let price = 100;
  const out: Candle[] = [];
  for (let i = 0; i < count; i++) {
    const drift = i < count * 0.28 ? -0.6 : i < count * 0.74 ? 1.05 : 0.35;
    const open = price;
    const close = open + drift * 1.5 + (rand() - 0.5) * 4.2;
    const high = Math.max(open, close) + rand() * 2.2;
    const low = Math.min(open, close) - rand() * 2.2;
    out.push({ o: open, c: close, h: high, l: low });
    price = close;
  }
  return out;
}

function layout(candles: Candle[], box: Box) {
  const min = Math.min(...candles.map((c) => c.l));
  const max = Math.max(...candles.map((c) => c.h));
  const range = max - min || 1;
  const step = (box.right - box.left) / candles.length;
  const y = (value: number) => box.top + ((max - value) / range) * (box.bottom - box.top);
  const points = candles.map((c, i) => ({ x: box.left + step * (i + 0.5), w: Math.max(2.4, step * 0.58), ...c }));
  const average = candles
    .map((_, i) => {
      if (i < 5) return null;
      const window = candles.slice(i - 5, i + 1);
      return { x: points[i]!.x, y: y(window.reduce((sum, c) => sum + c.c, 0) / window.length) };
    })
    .filter((p): p is { x: number; y: number } => p !== null);
  const avgPath = average.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  return { points, y, avgPath, last: points[points.length - 1]! };
}

/** Full-bleed candlestick backdrop used behind the hero copy. */
export function HeroChart() {
  const candles = makeCandles(62, 20261224);
  const { points, y, avgPath, last } = layout(candles, { left: 24, right: 1010, top: 110, bottom: 470 });

  return (
    <svg viewBox="0 0 1200 540" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      {[90, 150, 210, 270, 330, 390, 450].map((yy) => (
        <line key={yy} x1="0" x2="1200" y1={yy} y2={yy} stroke="var(--grid-line)" />
      ))}
      {[150, 300, 450, 600, 750, 900, 1050].map((xx) => (
        <line key={xx} x1={xx} x2={xx} y1="0" y2="540" stroke="var(--grid-line)" />
      ))}

      <rect x="280" y="336" width="740" height="32" fill="var(--c-up)" opacity="0.08" />
      <line x1="280" x2="1020" y1="336" y2="336" stroke="var(--c-up)" strokeDasharray="5 5" opacity="0.35" />
      <rect x="400" y="168" width="520" height="26" fill="var(--c-down)" opacity="0.07" />
      <line x1="400" x2="920" y1="194" y2="194" stroke="var(--c-down)" strokeDasharray="5 5" opacity="0.3" />

      {points.map((c, i) => {
        const up = c.c >= c.o;
        const color = up ? "var(--c-up)" : "var(--c-down)";
        const yO = y(c.o);
        const yC = y(c.c);
        return (
          <g key={i}>
            <line x1={c.x} y1={y(c.h)} x2={c.x} y2={y(c.l)} stroke={color} strokeWidth="1" opacity="0.8" />
            <rect x={c.x - c.w / 2} y={Math.min(yO, yC)} width={c.w} height={Math.max(1.5, Math.abs(yC - yO))} rx="0.8" fill={color} />
          </g>
        );
      })}

      <path d={avgPath} fill="none" stroke="var(--c-info)" strokeWidth="1.5" opacity="0.75" />
      <line x1="470" y1="150" x2="1010" y2="150" stroke="var(--c-accent)" strokeDasharray="4 4" opacity="0.85" />
      <circle cx="930" cy="150" r="3.5" fill="var(--c-accent)" />
      <text x="940" y="146" fontSize="10" fontWeight="700" fill="var(--c-info)">
        BOS
      </text>
      <text x="300" y="358" fontSize="9.5" fontWeight="600" fill="var(--c-up)" opacity="0.9">
        FVG ▲
      </text>

      <rect x="1076" y={y(last.c) - 11} width="54" height="22" rx="5" fill="var(--c-up)" />
      <text x="1103" y={y(last.c) + 4} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="var(--c-bg)">
        illus.
      </text>
    </svg>
  );
}

/** Compact candlestick chart inside the feature bento card. */
export function CardChart() {
  const candles = makeCandles(34, 7714);
  const { points, y, avgPath, last } = layout(candles, { left: 8, right: 330, top: 12, bottom: 176 });

  return (
    <svg viewBox="0 0 360 190" className="h-auto w-full" role="img" aria-label="Illustration of a candlestick chart with a moving average and a structure zone">
      {[48, 88, 128, 168].map((yy) => (
        <line key={yy} x1="0" x2="360" y1={yy} y2={yy} stroke="var(--grid-line)" />
      ))}
      <rect x="120" y="104" width="230" height="20" fill="var(--c-up)" opacity="0.09" />
      <line x1="120" x2="350" y1="104" y2="104" stroke="var(--c-up)" strokeDasharray="4 4" opacity="0.4" />
      {points.map((c, i) => {
        const up = c.c >= c.o;
        const color = up ? "var(--c-up)" : "var(--c-down)";
        const yO = y(c.o);
        const yC = y(c.c);
        return (
          <g key={i}>
            <line x1={c.x} y1={y(c.h)} x2={c.x} y2={y(c.l)} stroke={color} strokeWidth="0.9" opacity="0.8" />
            <rect x={c.x - c.w / 2} y={Math.min(yO, yC)} width={c.w} height={Math.max(1.4, Math.abs(yC - yO))} rx="0.7" fill={color} />
          </g>
        );
      })}
      <path d={avgPath} fill="none" stroke="var(--c-info)" strokeWidth="1.3" opacity="0.8" />
      <rect x="332" y={y(last.c) - 8} width="26" height="16" rx="4" fill="var(--c-up)" />
      <text x="345" y={y(last.c) + 3} textAnchor="middle" fontSize="8" fontWeight="700" fill="var(--c-bg)">
        illus.
      </text>
    </svg>
  );
}

const STRUCTURE_POINTS: Array<[number, number]> = [
  [34, 182],
  [96, 152],
  [148, 170],
  [212, 112],
  [262, 134],
  [322, 80],
  [374, 100],
  [434, 52],
  [484, 70],
  [540, 36],
];

/** Swing-point sketch used to illustrate the deterministic structure engine. */
export function StructureDiagram() {
  const line = STRUCTURE_POINTS.map(([x, yy]) => `${x},${yy}`).join(" ");
  const pivots: Array<{ x: number; y: number; label: string; above: boolean }> = [
    { x: 148, y: 170, label: "HL", above: false },
    { x: 212, y: 112, label: "HH", above: true },
    { x: 262, y: 134, label: "HL", above: false },
    { x: 434, y: 52, label: "HH", above: true },
  ];

  return (
    <svg viewBox="0 0 560 216" className="h-auto w-full" role="img" aria-label="Illustration of swing highs and lows, a break of structure and a fair value gap">
      {[56, 104, 152, 200].map((yy) => (
        <line key={yy} x1="0" x2="560" y1={yy} y2={yy} stroke="var(--grid-line)" />
      ))}
      <rect x="310" y="84" width="128" height="18" fill="var(--c-up)" opacity="0.1" />
      <line x1="212" x2="556" y1="112" y2="112" stroke="var(--c-accent)" strokeDasharray="5 4" opacity="0.9" />
      <text x="498" y="104" fontSize="10" fontWeight="700" fill="var(--c-info)">
        BOS
      </text>
      <text x="314" y="97" fontSize="9.5" fontWeight="600" fill="var(--c-up)">
        FVG
      </text>
      <polyline points={line} fill="none" stroke="var(--c-info)" strokeWidth="1.6" opacity="0.9" />
      {STRUCTURE_POINTS.map(([x, yy]) => (
        <circle key={`${x}-${yy}`} cx={x} cy={yy} r="4" fill="var(--c-surface)" stroke="var(--c-info)" strokeWidth="1.6" />
      ))}
      {pivots.map((p) => (
        <text key={p.label + p.x} x={p.x} y={p.above ? p.y - 12 : p.y + 22} textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--c-muted)">
          {p.label}
        </text>
      ))}
    </svg>
  );
}

const EQUITY = [52, 58, 55, 64, 71, 68, 77, 86, 81, 92, 99, 96, 107, 116, 112, 124, 134, 130, 142, 152];

/** Simulated equity curve for the backtesting card (illustrative only). */
export function EquityCurve() {
  const coords = EQUITY.map((value, i) => ({
    x: 22 + i * 26.6,
    y: 196 - (value - 40) * 1.35,
  }));
  const line = coords.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const area = `${line} L${coords[coords.length - 1]!.x.toFixed(1)} 200 L22 200 Z`;

  return (
    <svg viewBox="0 0 560 216" className="h-auto w-full" role="img" aria-label="Illustration of a rising simulated equity curve">
      <defs>
        <linearGradient id="equity-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--c-up)" stopOpacity="0.24" />
          <stop offset="100%" stopColor="var(--c-up)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[56, 104, 152, 200].map((yy) => (
        <line key={yy} x1="0" x2="560" y1={yy} y2={yy} stroke="var(--grid-line)" />
      ))}
      <line x1="22" x2="538" y1="60" y2="60" stroke="var(--c-down)" strokeDasharray="4 4" opacity="0.5" />
      <text x="470" y="52" fontSize="9.5" fontWeight="600" fill="var(--c-down)">
        max DD
      </text>
      <path d={area} fill="url(#equity-fill)" />
      <path d={line} fill="none" stroke="var(--c-up)" strokeWidth="1.8" />
      <circle cx={coords[coords.length - 1]!.x} cy={coords[coords.length - 1]!.y} r="4" fill="var(--c-up)" />
      <text x="22" y="212" fontSize="9" fill="var(--c-faint)">
        simulated equity · illustrative, not a performance claim
      </text>
    </svg>
  );
}

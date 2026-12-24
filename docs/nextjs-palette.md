# Next.js / Vercel Geist colour system

The SLK Radar–parity chart workspace takes its light and dark themes from the
Geist colour scales used across Next.js and vercel.com: `background-100/200`,
the neutral gray ramp, and the blue / red / green / amber / purple accents.
Solid controls use the 700 steps; text and icons on a theme background use the
900 steps so contrast stays readable in both modes.

## Tokens (`src/app/globals.css`, `src/components/chart/palette.ts`)

| Role | Light | Dark |
| --- | --- | --- |
| Canvas / page background | `#ffffff` | `#0a0a0a` |
| Secondary background | `#fafafa` | `#000000` |
| Panel / hover surface | `#f2f2f2` | `#1a1a1a` |
| Chips, active rows, toolbars | `#ebebeb` | `#292929` |
| Border | `#ebebeb` | `#2e2e2e` |
| Strong border | `#c9c9c9` | `#454545` |
| Primary text | `#171717` | `#ededed` |
| Muted text | `#4d4d4d` | `#a1a1a1` |
| Faint text | `#7d7d7d` | `#878787` |
| Accent fill / button | `#0072f5` | `#52a8ff` (ink `#0a0a0a`) |
| Accent hover | `#0062d1` | `#0091ff` |
| Up / down | `#297a3a` / `#cb2a2f` | `#62c073` / `#ff6166` |
| Warning | `#a35200` | `#f2a20d` |
| Info | `#0068d6` | `#52a8ff` |
| Purple | `#7820bc` | `#bf7af0` |
| Grid | `rgba(23, 23, 23, 0.055)` | `rgba(237, 237, 237, 0.055)` |

Chart candles and drawing defaults use the 700 steps from the same scales
(`#45a557` green, `#e5484d` red, `#0072f5` blue, `#ffb224` amber, `#8e4ec6`
purple, `#ea3e83` pink, `#12a594` teal, `#8f8f8f` gray) because they sit on
canvas backgrounds rather than theme surfaces.

The fixed-dark `.landing` scope and the chart-snapshot canvas
(`src/lib/client/image.ts`) use the dark set, with the blue-700 fill step for
buttons that carry white labels.

## Where to change it

- Global UI tokens: `:root`, `[data-theme="light"]`, `[data-theme="dark"]`, `.landing` in `src/app/globals.css`.
- Canvas drawing (candles, grid, legend, drawings, indicator series): `getChartPalette(theme)` and `TYPE_PALETTES` in `src/components/chart/palette.ts`.
- Stored candle/drawing defaults: `DEFAULT_APPEARANCE` in `src/store/chart.ts`.
- Indicator default colours: `CUSTOM_SCRIPT_COLORS`, `INSTANCE_COLORS` and `INDICATOR_DEFS` in `src/lib/indicators.ts`, plus `DEFAULT_PLOT_COLORS` in `src/lib/indicator-dsl.ts`.
- Mobile browser chrome: `viewport.themeColor` in `src/app/layout.tsx`.

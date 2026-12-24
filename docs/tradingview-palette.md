# TradingView colour system

The SLK Radar–parity chart workspace now takes its colour tokens from TradingView so both themes read as one
product instead of two skins. Values were sampled from tradingview.com in light and dark.

## Tokens (`src/app/globals.css`, `src/components/chart/palette.ts`)

| Role | Light | Dark |
| --- | --- | --- |
| Canvas / chart background | `#ffffff` | `#131722` |
| Panel / hover surface | `#f0f3fa` | `#1e222d` |
| Chips, active rows, toolbars | `#ebebeb` | `#2a2e39` |
| Border | `#ebebeb` | `#2a2e39` |
| Primary text | `#131722` | `#d1d4dc` |
| Muted text | `#787b86` | `#8f96a3` |
| Faint text | `#9598a1` | `#5d606b` |
| Accent | `#2962ff` | `#2962ff` |
| Up / down | `#089981` / `#f23645` | `#089981` / `#f23645` |
| Grid | `rgba(19,23,34,0.045)` | `rgba(209,212,220,0.045)` |

The fixed-dark `.landing` scope and the chart-snapshot canvas (`src/lib/client/image.ts`) use the same dark set.

## Where to change it

- Global UI tokens: `:root`, `[data-theme="light"]`, `[data-theme="dark"]`, `.landing` in `src/app/globals.css`.
- Canvas drawing (candles, grid, legend, drawings): `getChartPalette(theme)` in `src/components/chart/palette.ts`.
- Mobile browser chrome: `viewport.themeColor` in `src/app/layout.tsx`.

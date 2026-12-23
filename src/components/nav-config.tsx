"use client";

import {
  BellRing,
  Brain,
  ChartCandlestick,
  FlaskConical,
  Gauge,
  LayoutDashboard,
  NotebookPen,
  Radar,
  Settings,
  Sparkles,
  Star,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  section: "Workspace" | "Trading ops" | "Account";
  description: string;
  keywords?: string;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, section: "Workspace", description: "Market overview, watchlist pulse and workspace shortcuts", keywords: "home overview" },
  { href: "/charts", label: "Charts", icon: ChartCandlestick, section: "Workspace", description: "Multi-chart workspace with indicators, drawings, SMC overlays and replay", keywords: "chart candlestick drawing replay layout" },
  { href: "/watchlist", label: "Watchlist", icon: Star, section: "Workspace", description: "Track live quotes across multiple watchlists", keywords: "symbols quotes lists" },
  { href: "/scanner", label: "Scanner", icon: Radar, section: "Workspace", description: "Scan markets with the deterministic structure checklist", keywords: "scan screener momentum breakout structure" },
  { href: "/intelligence", label: "Intelligence", icon: Brain, section: "Workspace", description: "Market structure, multi-timeframe alignment and computed insights", keywords: "smc structure bos choch fvg smart money bias" },
  { href: "/alerts", label: "Alerts", icon: BellRing, section: "Trading ops", description: "Price, indicator and structure alerts with trigger history", keywords: "notifications price alert rsi bos" },
  { href: "/journal", label: "Journal", icon: NotebookPen, section: "Trading ops", description: "Trade journal with setups, notes, tags and screenshots", keywords: "trades notes log setups" },
  { href: "/performance", label: "Performance", icon: Gauge, section: "Trading ops", description: "Win rate, profit factor, drawdown and performance breakdowns", keywords: "analytics stats pnl equity drawdown" },
  { href: "/backtesting", label: "Backtesting", icon: FlaskConical, section: "Trading ops", description: "Simulate strategies on historical candles with fees and slippage", keywords: "backtest strategy ma cross rsi breakout" },
  { href: "/assistant", label: "AI Assistant", icon: Sparkles, section: "Trading ops", description: "Chart-aware AI analyst grounded in computed context", keywords: "ai groq chat analyst gpt" },
  { href: "/settings", label: "Settings", icon: Settings, section: "Account", description: "Appearance, data, alerts and workspace preferences", keywords: "preferences theme defaults data" },
  { href: "/profile", label: "Profile", icon: UserRound, section: "Account", description: "Account, cloud sync, data export and import", keywords: "account cloud supabase sync export" },
];

export function findNav(pathname: string): NavItem | undefined {
  return NAV_ITEMS.find((n) => pathname === n.href || pathname.startsWith(`${n.href}/`));
}

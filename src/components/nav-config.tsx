"use client";

import {
  BellRing,
  ChartCandlestick,
  NotebookPen,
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
  { href: "/charts", label: "Charts", icon: ChartCandlestick, section: "Workspace", description: "Multi-chart workspace with indicators, drawings, SMC overlays and replay", keywords: "chart candlestick drawing replay layout" },
  { href: "/watchlist", label: "Watchlist", icon: Star, section: "Workspace", description: "Track live quotes across multiple watchlists", keywords: "symbols quotes lists" },
  { href: "/alerts", label: "Alerts", icon: BellRing, section: "Trading ops", description: "Price, indicator and structure alerts with trigger history", keywords: "notifications price alert rsi bos" },
  { href: "/journal", label: "Journal", icon: NotebookPen, section: "Trading ops", description: "Trade journal with setups, notes, tags and screenshots", keywords: "trades notes log setups" },
  { href: "/assistant", label: "AI Assistant", icon: Sparkles, section: "Trading ops", description: "Chart-aware AI analyst grounded in computed context", keywords: "ai groq chat analyst gpt" },
  { href: "/settings", label: "Settings", icon: Settings, section: "Account", description: "Appearance, data, alerts and workspace preferences", keywords: "preferences theme defaults data" },
  { href: "/profile", label: "Profile", icon: UserRound, section: "Account", description: "Account, cloud sync, data export and import", keywords: "account cloud supabase sync export" },
];

export function findNav(pathname: string): NavItem | undefined {
  return NAV_ITEMS.find((n) => pathname === n.href || pathname.startsWith(`${n.href}/`));
}

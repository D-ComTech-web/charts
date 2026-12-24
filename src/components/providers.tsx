"use client";

import { useEffect, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { AuthProvider } from "@/components/auth-provider";
import { NewsReminderMonitor } from "@/components/chart/NewsReminderMonitor";
import { SyncBridge } from "@/components/sync-bridge";
import { usePreferences } from "@/store/preferences";
import { useToasts, type ToastKind } from "@/lib/client/toast";

function ThemeSync({ children }: { children: ReactNode }) {
  const theme = usePreferences((s) => s.theme);
  const reduceMotion = usePreferences((s) => s.reduceMotion);
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);
  useEffect(() => {
    document.documentElement.setAttribute("data-reduce-motion", reduceMotion ? "true" : "false");
  }, [reduceMotion]);
  return <>{children}</>;
}

const TOAST_ICON: Record<ToastKind, ReactNode> = {
  success: <CheckCircle2 size={18} className="text-up" />,
  error: <XCircle size={18} className="text-down" />,
  info: <Info size={18} className="text-info" />,
  warning: <AlertTriangle size={18} className="text-warn" />,
};

function ToastViewport() {
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-start gap-3 rounded-xl border border-line-strong bg-surface p-3 shadow-[0_18px_50px_-20px_rgba(0,0,0,0.65)] animate-fade-up"
          role="status"
        >
          <div className="mt-0.5 shrink-0">{TOAST_ICON[t.kind]}</div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">{t.title}</p>
            {t.message ? <p className="mt-0.5 text-xs leading-relaxed text-muted">{t.message}</p> : null}
          </div>
          <button onClick={() => dismiss(t.id)} className="rounded-md p-1 text-faint transition hover:bg-surface-2 hover:text-ink" aria-label="Dismiss notification">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ThemeSync>
          <SyncBridge />
          <NewsReminderMonitor />
          {children}
          <ToastViewport />
        </ThemeSync>
      </AuthProvider>
    </QueryClientProvider>
  );
}

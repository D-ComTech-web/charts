"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { Spinner } from "@/components/ui";
import { getSupabaseBrowser } from "@/lib/cloud/supabase";

function CallbackInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = getSupabaseBrowser();
      if (!supabase) {
        router.replace("/login");
        return;
      }
      const code = params.get("code");
      const errorDescription = params.get("error_description");
      if (errorDescription) {
        setError(errorDescription);
        return;
      }
      try {
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
        }
        const { data } = await supabase.auth.getSession();
        if (cancelled) return;
        if (data.session) router.replace("/dashboard");
        else router.replace("/login");
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "The confirmation link is invalid or has expired.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [params, router]);

  return (
    <AuthShell title={error ? "Confirmation link problem" : "Confirming your account…"} subtitle={error ? undefined : "Exchanging the secure link for a session."}>
      {error ? (
        <div className="space-y-4 text-center">
          <p className="text-sm leading-relaxed text-muted">{error}</p>
          <Link href="/login" className="inline-flex text-sm font-semibold text-accent hover:text-accent-strong">
            Back to sign in
          </Link>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 py-6 text-sm text-muted">
          <Spinner size={22} />
          One moment…
        </div>
      )}
    </AuthShell>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={null}>
      <CallbackInner />
    </Suspense>
  );
}

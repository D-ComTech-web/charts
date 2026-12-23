"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CloudOff, LockKeyhole, Mail } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { AuthShell } from "@/components/auth-shell";
import { Button, Callout, Field, Input } from "@/components/ui";
import { toast } from "@/lib/client/toast";

export default function LoginPage() {
  const { configured, user, ready, signIn } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (ready && configured && user) router.replace("/dashboard");
  }, [ready, configured, user, router]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    const res = await signIn(email, password);
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    toast("Welcome back", { kind: "success", message: "Signed in. Pulling your synced workspace…" });
    router.replace("/dashboard");
  }

  return (
    <AuthShell
      title="Sign in to Vantick"
      subtitle="Access your synced watchlists, chart layouts, alerts, journal and AI conversations from any device."
      footer={
        <>
          New to Vantick?{" "}
          <Link href="/signup" className="font-semibold text-accent hover:text-accent-strong">
            Create an account
          </Link>
        </>
      }
    >
      {!configured ? (
        <div className="space-y-4">
          <Callout tone="warn" title="Accounts are not configured on this deployment" icon={<CloudOff size={15} />}>
            Supabase environment variables (<code className="font-mono text-[11px]">NEXT_PUBLIC_SUPABASE_URL</code> and <code className="font-mono text-[11px]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>) are missing. Vantick is running in <strong className="text-ink">local mode</strong> — everything works and your data stays in this browser.
          </Callout>
          <Button variant="primary" className="w-full" onClick={() => router.push("/dashboard")} icon={<ArrowRight size={15} />}>
            Continue to the workspace
          </Button>
          <p className="text-center text-xs leading-relaxed text-faint">
            See <code className="font-mono">README.md</code> → “Connect Supabase &amp; Groq” for setup steps.
          </p>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {error ? (
            <Callout tone="down" title="Could not sign in">
              {error}
            </Callout>
          ) : null}
          <Field label="Email" htmlFor="login-email">
            <div className="relative">
              <Mail size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <Input id="login-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className="pl-9" required />
            </div>
          </Field>
          <Field label="Password" htmlFor="login-password">
            <div className="relative">
              <LockKeyhole size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <Input id="login-password" type="password" autoComplete="current-password" placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} className="pl-9" required />
            </div>
          </Field>
          <div className="flex justify-end">
            <Link href="/reset-password" className="text-xs font-medium text-accent hover:text-accent-strong">
              Forgot password?
            </Link>
          </div>
          <Button type="submit" variant="primary" className="w-full" loading={busy} icon={!busy ? <ArrowRight size={15} /> : undefined}>
            Sign in
          </Button>
        </form>
      )}
    </AuthShell>
  );
}

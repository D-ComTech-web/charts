"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CloudOff, Mail, UserRound, LockKeyhole, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { AuthShell } from "@/components/auth-shell";
import { Button, Callout, Field, Input } from "@/components/ui";
import { toast } from "@/lib/client/toast";

export default function SignupPage() {
  const { configured, user, ready, signUp } = useAuth();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);

  useEffect(() => {
    if (ready && configured && user) router.replace("/dashboard");
  }, [ready, configured, user, router]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError("Please enter a display name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter a valid email address.");
    if (password.length < 6) return setError("Password must be at least 6 characters.");
    if (password !== confirm) return setError("Passwords do not match.");
    setBusy(true);
    const res = await signUp(email, password, name);
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.needsConfirmation) {
      setNeedsConfirmation(true);
      return;
    }
    toast("Account created", { kind: "success", message: "Your workspace will sync to Supabase." });
    router.replace("/dashboard");
  }

  return (
    <AuthShell
      title="Create your Vantick account"
      subtitle="Optional cloud sync for your watchlists, layouts, alerts, journal and AI chats. Everything works without an account too."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-accent hover:text-accent-strong">
            Sign in
          </Link>
        </>
      }
    >
      {!configured ? (
        <div className="space-y-4">
          <Callout tone="warn" title="Accounts are not configured on this deployment" icon={<CloudOff size={15} />}>
            Supabase environment variables are missing, so sign-up is disabled. Vantick runs in <strong className="text-ink">local mode</strong> with all features except cloud sync and server-side alerts.
          </Callout>
          <Button variant="primary" className="w-full" onClick={() => router.push("/dashboard")} icon={<ArrowRight size={15} />}>
            Continue in local mode
          </Button>
        </div>
      ) : needsConfirmation ? (
        <div className="space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-up/30 bg-up/10 text-up">
            <CheckCircle2 size={22} />
          </div>
          <div>
            <p className="text-sm font-semibold text-ink">Check your inbox</p>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              We sent a confirmation link to <span className="font-medium text-ink">{email}</span>. Open it to activate your account, then sign in.
            </p>
          </div>
          <Link href="/login" className="inline-flex text-sm font-semibold text-accent hover:text-accent-strong">
            Go to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {error ? (
            <Callout tone="down" title="Could not create account">
              {error}
            </Callout>
          ) : null}
          <Field label="Display name" htmlFor="signup-name">
            <div className="relative">
              <UserRound size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <Input id="signup-name" autoComplete="name" placeholder="How should we address you?" value={name} onChange={(e) => setName(e.target.value)} className="pl-9" required />
            </div>
          </Field>
          <Field label="Email" htmlFor="signup-email">
            <div className="relative">
              <Mail size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <Input id="signup-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className="pl-9" required />
            </div>
          </Field>
          <Field label="Password" hint="At least 6 characters." htmlFor="signup-password">
            <div className="relative">
              <LockKeyhole size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <Input id="signup-password" type="password" autoComplete="new-password" placeholder="Create a password" value={password} onChange={(e) => setPassword(e.target.value)} className="pl-9" required />
            </div>
          </Field>
          <Field label="Confirm password" htmlFor="signup-confirm">
            <div className="relative">
              <LockKeyhole size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <Input id="signup-confirm" type="password" autoComplete="new-password" placeholder="Repeat your password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="pl-9" required />
            </div>
          </Field>
          <Button type="submit" variant="primary" className="w-full" loading={busy} icon={!busy ? <ArrowRight size={15} /> : undefined}>
            Create account
          </Button>
          <p className="text-center text-[11px] leading-relaxed text-faint">
            By creating an account you agree that Vantick is an educational analysis tool and does not provide financial advice.
          </p>
        </form>
      )}
    </AuthShell>
  );
}

"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CloudOff, LockKeyhole, Mail, MailCheck } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { AuthShell } from "@/components/auth-shell";
import { Button, Callout, Field, Input } from "@/components/ui";
import { toast } from "@/lib/client/toast";
import { getSupabaseBrowser } from "@/lib/cloud/supabase";

export default function ResetPasswordPage() {
  const { configured, user, ready, resetPassword, updatePassword } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"request" | "update" | "sent">("request");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // A recovery link signs the user in (PASSWORD_RECOVERY) or yields a session, so we can set a new password.
  useEffect(() => {
    if (!configured) return;
    const supabase = getSupabaseBrowser();
    if (!supabase) return;
    if (ready && user) setMode("update");
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (session && window.location.hash.includes("type=recovery"))) setMode("update");
    });
    return () => data.subscription.unsubscribe();
  }, [configured, ready, user]);

  async function onRequest(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter a valid email address.");
    setBusy(true);
    const res = await resetPassword(email);
    setBusy(false);
    if (res.error) return setError(res.error);
    setMode("sent");
  }

  async function onUpdate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 6) return setError("Password must be at least 6 characters.");
    if (password !== confirm) return setError("Passwords do not match.");
    setBusy(true);
    const res = await updatePassword(password);
    setBusy(false);
    if (res.error) return setError(res.error);
    toast("Password updated", { kind: "success", message: "You are signed in with your new password." });
    router.replace("/dashboard");
  }

  return (
    <AuthShell
      title={mode === "update" ? "Choose a new password" : "Reset your password"}
      subtitle={mode === "update" ? "Your recovery link is active. Set a new password to finish." : "We will email you a secure link to set a new password."}
      footer={
        <Link href="/login" className="font-semibold text-accent hover:text-accent-strong">
          ← Back to sign in
        </Link>
      }
    >
      {!configured ? (
        <Callout tone="warn" title="Accounts are not configured on this deployment" icon={<CloudOff size={15} />}>
          Password reset needs Supabase credentials. Vantick is running in local mode and has no cloud password to reset.
        </Callout>
      ) : mode === "sent" ? (
        <div className="space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-up/30 bg-up/10 text-up">
            <MailCheck size={22} />
          </div>
          <p className="text-sm leading-relaxed text-muted">
            If an account exists for <span className="font-medium text-ink">{email}</span>, a reset link is on its way. Open it on this device to choose a new password.
          </p>
          <Button variant="secondary" onClick={() => setMode("request")}>
            Use a different email
          </Button>
        </div>
      ) : mode === "update" ? (
        <form onSubmit={onUpdate} className="space-y-4" noValidate>
          {error ? (
            <Callout tone="down" title="Could not update password">
              {error}
            </Callout>
          ) : null}
          <Field label="New password" hint="At least 6 characters." htmlFor="reset-password">
            <div className="relative">
              <LockKeyhole size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <Input id="reset-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="pl-9" required />
            </div>
          </Field>
          <Field label="Confirm new password" htmlFor="reset-confirm">
            <div className="relative">
              <LockKeyhole size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <Input id="reset-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="pl-9" required />
            </div>
          </Field>
          <Button type="submit" variant="primary" className="w-full" loading={busy} icon={!busy ? <ArrowRight size={15} /> : undefined}>
            Update password
          </Button>
        </form>
      ) : (
        <form onSubmit={onRequest} className="space-y-4" noValidate>
          {error ? (
            <Callout tone="down" title="Could not send reset email">
              {error}
            </Callout>
          ) : null}
          <Field label="Email" htmlFor="reset-email">
            <div className="relative">
              <Mail size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <Input id="reset-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className="pl-9" required />
            </div>
          </Field>
          <Button type="submit" variant="primary" className="w-full" loading={busy} icon={!busy ? <ArrowRight size={15} /> : undefined}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthShell>
  );
}

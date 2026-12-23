"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { getSupabaseBrowser, isSupabaseConfigured } from "@/lib/cloud/supabase";

export interface AuthContextValue {
  configured: boolean;
  ready: boolean;
  user: User | null;
  session: Session | null;
  displayName: string;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string, displayName: string) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (password: string) => Promise<{ error: string | null }>;
  updateDisplayName: (name: string) => Promise<{ error: string | null }>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function friendlyAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "Incorrect email or password.";
  if (m.includes("email not confirmed")) return "Please confirm your email address via the link we sent, then sign in.";
  if (m.includes("user already registered")) return "An account with this email already exists. Try signing in.";
  if (m.includes("password should be at least")) return "Password must be at least 6 characters.";
  if (m.includes("rate limit") || m.includes("too many")) return "Too many attempts. Please wait a minute and try again.";
  if (m.includes("failed to fetch") || m.includes("network")) return "Network error reaching Supabase. Check your internet connection and Supabase URL.";
  return message;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = isSupabaseConfigured();
  const [ready, setReady] = useState(!configured);
  const [session, setSession] = useState<Session | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const supabase = getSupabaseBrowser();
    if (!supabase) {
      setReady(true);
      return;
    }
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mounted.current) return;
        if (error) setAuthError(friendlyAuthError(error.message));
        setSession(data.session ?? null);
      })
      .finally(() => {
        if (mounted.current) setReady(true);
      });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted.current) return;
      setSession(nextSession);
      setReady(true);
    });
    return () => {
      mounted.current = false;
      sub.subscription.unsubscribe();
    };
  }, [configured]);

  const signIn = useCallback(async (email: string, password: string) => {
    const supabase = getSupabaseBrowser();
    if (!supabase) return { error: "Accounts are not configured on this deployment. The app is running in local workspace mode." };
    setAuthError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      const msg = friendlyAuthError(error.message);
      setAuthError(msg);
      return { error: msg };
    }
    return { error: null };
  }, []);

  const signUp = useCallback(async (email: string, password: string, displayName: string) => {
    const supabase = getSupabaseBrowser();
    if (!supabase) return { error: "Accounts are not configured on this deployment. The app is running in local workspace mode.", needsConfirmation: false };
    setAuthError(null);
    const redirect = typeof window !== "undefined" ? `${window.location.origin}/auth/callback` : undefined;
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { display_name: displayName.trim() }, emailRedirectTo: redirect },
    });
    if (error) {
      const msg = friendlyAuthError(error.message);
      setAuthError(msg);
      return { error: msg, needsConfirmation: false };
    }
    return { error: null, needsConfirmation: !data.session };
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseBrowser();
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const supabase = getSupabaseBrowser();
    if (!supabase) return { error: "Accounts are not configured on this deployment." };
    const redirect = typeof window !== "undefined" ? `${window.location.origin}/reset-password` : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect });
    return { error: error ? friendlyAuthError(error.message) : null };
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    const supabase = getSupabaseBrowser();
    if (!supabase) return { error: "Accounts are not configured on this deployment." };
    const { error } = await supabase.auth.updateUser({ password });
    return { error: error ? friendlyAuthError(error.message) : null };
  }, []);

  const updateDisplayName = useCallback(async (name: string) => {
    const supabase = getSupabaseBrowser();
    if (!supabase) return { error: "Accounts are not configured on this deployment." };
    const clean = name.trim().slice(0, 60);
    const { data, error } = await supabase.auth.updateUser({ data: { display_name: clean } });
    if (error) return { error: friendlyAuthError(error.message) };
    const user = data.user;
    if (user) {
      await supabase.from("profiles").upsert({ id: user.id, display_name: clean, email: user.email ?? null }, { onConflict: "id" });
    }
    return { error: null };
  }, []);

  const refresh = useCallback(async () => {
    const supabase = getSupabaseBrowser();
    if (!supabase) return;
    const { data } = await supabase.auth.getSession();
    setSession(data.session ?? null);
  }, []);

  const user = session?.user ?? null;
  const displayName = useMemo(() => {
    if (!user) return "";
    const meta = user.user_metadata as { display_name?: string } | undefined;
    return meta?.display_name?.trim() || user.email?.split("@")[0] || "Trader";
  }, [user]);

  const value = useMemo<AuthContextValue>(
    () => ({ configured, ready, user, session, displayName, authError, signIn, signUp, signOut, resetPassword, updatePassword, updateDisplayName, refresh }),
    [configured, ready, user, session, displayName, authError, signIn, signUp, signOut, resetPassword, updatePassword, updateDisplayName, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>.");
  return ctx;
}

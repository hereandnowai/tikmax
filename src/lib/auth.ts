import type { Session } from '@supabase/supabase-js';
import * as QueryParams from 'expo-auth-session/build/QueryParams';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';
import { useSettings } from '@/store/settingsStore';

WebBrowser.maybeCompleteAuthSession();

/**
 * Turn the URL Supabase redirected back to into a session.
 * The implicit flow puts tokens in the fragment, PKCE puts a code in the
 * query; `getQueryParams` handles both.
 */
export async function createSessionFromUrl(url: string): Promise<Session | null> {
  const { params, errorCode } = QueryParams.getQueryParams(url);
  if (errorCode) throw new Error(errorCode);
  if (params.error_description) throw new Error(String(params.error_description));

  const { access_token, refresh_token, code } = params;
  if (access_token && refresh_token) {
    const { data, error } = await supabase.auth.setSession({ access_token, refresh_token });
    if (error) throw error;
    return data.session;
  }
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return data.session;
  }
  return null;
}

/**
 * Google sign-in that works inside Expo Go: Supabase's hosted OAuth page opens
 * in the system browser and we catch the redirect back to the app.
 */
export async function signInWithGoogle(): Promise<Session | null> {
  if (Platform.OS === 'web') {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) throw error;
    return null;
  }

  const redirectTo = Linking.createURL('auth/callback');
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return null; // the traveller backed out
  return createSessionFromUrl(result.url);
}

export async function signInWithPassword(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
}

export interface SignUpInput {
  fullName: string;
  email: string;
  password: string;
  countryCode: string;
  language: 'fr' | 'en';
}

export async function signUpWithPassword(input: SignUpInput): Promise<{ needsEmailConfirmation: boolean }> {
  const { data, error } = await supabase.auth.signUp({
    email: input.email.trim(),
    password: input.password,
    options: {
      // Read by the `handle_new_user` trigger to seed the profile. Note that
      // the trigger deliberately ignores any `role` in this payload: metadata
      // is client-controlled, so honouring it would be a way to mint an admin.
      data: {
        full_name: input.fullName.trim(),
        country_code: input.countryCode,
        language: input.language,
      },
    },
  });
  if (error) throw error;
  return { needsEmailConfirmation: !data.session };
}

/** Change the signed-in user's password. Only meaningful for e-mail accounts. */
export async function changePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

/**
 * Password rules. Eight characters with a digit and a letter is the floor for
 * an account that can move money; anything less and a shared handset becomes a
 * shared wallet.
 */
export function passwordProblem(password: string): 'short' | 'weak' | null {
  if (password.length < 8) return 'short';
  if (!/\d/.test(password) || !/[A-Za-zÀ-ÿ]/.test(password)) return 'weak';
  return null;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

/** Current session, kept in sync with Supabase. `undefined` while loading. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) setSession(data.session);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      if (!cancelled) setSession(next);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  return session;
}

/**
 * Mirrors the signed-in profile's saved language and country into the local
 * settings store, so someone who set French on their phone and then signs in
 * on a borrowed handset gets their own preferences back.
 */
export function useSyncProfilePreferences(
  profile: { preferred_language?: 'fr' | 'en' | null; country_code?: string | null } | undefined,
): void {
  const setLanguage = useSettings((s) => s.setLanguage);
  const setCountry = useSettings((s) => s.setCountry);

  useEffect(() => {
    if (!profile) return;
    if (profile.preferred_language) setLanguage(profile.preferred_language);
    if (profile.country_code) setCountry(profile.country_code);
  }, [profile, setLanguage, setCountry]);
}

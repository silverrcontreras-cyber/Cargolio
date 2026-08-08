import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Converts any "no limit" sentinel (null, undefined, -1, NaN, 0) to "Unlimited". */
export function fmtLimit(v: number | null | undefined): string {
  if (v == null || v <= 0 || !isFinite(v)) return 'Unlimited';
  return String(v);
}

/**
 * Resolve the application's base URL for auth redirect links.
 *
 * Priority:
 *  1. VITE_APP_URL env var (production build / .env override).
 *  2. window.location.origin (dev server, preview deployments).
 *  3. https://cargolio.com (last-resort production fallback).
 *
 * Never returns a localhost URL in a production build unless the env var
 * is explicitly set to localhost.
 */
export function appBaseUrl(): string {
  const envUrl = (import.meta.env.VITE_APP_URL as string | undefined)?.trim().replace(/\/+$/, '');
  if (envUrl) return envUrl;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'https://cargolio.com';
}

/** Build a full auth-redirect URL for the given path (e.g. '/reset-password'). */
export function authRedirectUrl(path: string): string {
  const base = appBaseUrl();
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${cleanPath}`;
}

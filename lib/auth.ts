import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { timingSafeEqual } from "node:crypto";

const SESSION_COOKIE = "admin_session";
const SESSION_VALUE = "authenticated";
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

type LoginAttemptState = {
  attempts: number;
  windowStart: number;
  lockedUntil: number;
};

const loginAttempts = new Map<string, LoginAttemptState>();

const normalizeEmail = (email: string): string => email.trim().toLowerCase();

function safeEqual(left: string, right: string): boolean {
  const leftBuf = Buffer.from(left);
  const rightBuf = Buffer.from(right);

  if (leftBuf.length !== rightBuf.length) {
    return false;
  }

  return timingSafeEqual(leftBuf, rightBuf);
}

function readLoginState(identifier: string): LoginAttemptState {
  const now = Date.now();
  const current = loginAttempts.get(identifier);

  if (!current) {
    const freshState: LoginAttemptState = {
      attempts: 0,
      windowStart: now,
      lockedUntil: 0,
    };
    loginAttempts.set(identifier, freshState);
    return freshState;
  }

  if (now - current.windowStart > LOGIN_WINDOW_MS) {
    current.attempts = 0;
    current.windowStart = now;
    current.lockedUntil = 0;
  }

  return current;
}

export function getAdminLoginThrottle(identifier: string): {
  allowed: boolean;
  retryAfterMs: number;
} {
  const normalized = identifier.trim().toLowerCase();
  const now = Date.now();
  const state = readLoginState(normalized);

  if (state.lockedUntil > now) {
    return { allowed: false, retryAfterMs: state.lockedUntil - now };
  }

  return { allowed: true, retryAfterMs: 0 };
}

export function recordAdminLoginFailure(identifier: string): {
  locked: boolean;
  retryAfterMs: number;
} {
  const normalized = identifier.trim().toLowerCase();
  const now = Date.now();
  const state = readLoginState(normalized);

  state.attempts += 1;

  if (state.attempts >= LOGIN_MAX_ATTEMPTS) {
    state.lockedUntil = now + LOGIN_LOCKOUT_MS;
    return { locked: true, retryAfterMs: LOGIN_LOCKOUT_MS };
  }

  return { locked: false, retryAfterMs: 0 };
}

export function clearAdminLoginFailures(identifier: string): void {
  const normalized = identifier.trim().toLowerCase();
  loginAttempts.delete(normalized);
}

/**
 * Verify admin credentials from .env
 */
export function verifyAdminCredentials(
  email: string,
  password: string
): boolean {
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword) {
    console.error("ADMIN_EMAIL or ADMIN_PASSWORD not set in .env");
    return false;
  }

  return (
    safeEqual(normalizeEmail(email), normalizeEmail(adminEmail)) &&
    safeEqual(password, adminPassword)
  );
}

/**
 * Set admin session cookie
 */
export async function setAdminSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, SESSION_VALUE, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7, // 7 days
    path: "/",
  });
}

/**
 * Check if admin is authenticated
 */
export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const session = cookieStore.get(SESSION_COOKIE);
  return session?.value === SESSION_VALUE;
}

/**
 * Clear admin session
 */
export async function clearAdminSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

/**
 * Require admin auth — redirect to login if not authenticated
 */
export async function requireAdmin(): Promise<void> {
  if (!(await isAdminAuthenticated())) {
    redirect("/login");
  }
}

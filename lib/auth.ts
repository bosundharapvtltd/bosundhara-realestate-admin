import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const SESSION_COOKIE = "admin_session";
const SESSION_VALUE = "authenticated";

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

  return email === adminEmail && password === adminPassword;
}

/**
 * Set admin session cookie
 */
export function setAdminSession(): void {
  const cookieStore = cookies();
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
export function isAdminAuthenticated(): boolean {
  const cookieStore = cookies();
  const session = cookieStore.get(SESSION_COOKIE);
  return session?.value === SESSION_VALUE;
}

/**
 * Clear admin session
 */
export function clearAdminSession(): void {
  const cookieStore = cookies();
  cookieStore.delete(SESSION_COOKIE);
}

/**
 * Require admin auth — redirect to login if not authenticated
 */
export function requireAdmin(): void {
  if (!isAdminAuthenticated()) {
    redirect("/login");
  }
}

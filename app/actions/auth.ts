"use server";

import {
  verifyAdminCredentials,
  setAdminSession,
  clearAdminSession,
  getAdminLoginThrottle,
  recordAdminLoginFailure,
  clearAdminLoginFailures,
} from "@/lib/auth";
import { redirect } from "next/navigation";
import { headers } from "next/headers";

async function getRequestIdentifier(email: string): Promise<string> {
  const headerStore = await headers();
  const forwardedFor = headerStore.get("x-forwarded-for") || "";
  const ip = forwardedFor.split(",")[0]?.trim() || headerStore.get("x-real-ip") || "unknown";
  return `${ip}:${email.trim().toLowerCase()}`;
}

export async function loginAction(
  _prevState: { error: string } | null,
  formData: FormData
): Promise<{ error: string } | null> {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  if (!email || !password) {
    return { error: "Email and password are required" };
  }

  const identifier = await getRequestIdentifier(email);
  const throttle = getAdminLoginThrottle(identifier);
  if (!throttle.allowed) {
    const retryInMinutes = Math.max(1, Math.ceil(throttle.retryAfterMs / 60000));
    return { error: `Too many failed attempts. Try again in ${retryInMinutes} minute(s).` };
  }

  const isValid = verifyAdminCredentials(email, password);

  if (!isValid) {
    const failureState = recordAdminLoginFailure(identifier);
    if (failureState.locked) {
      const retryInMinutes = Math.max(1, Math.ceil(failureState.retryAfterMs / 60000));
      return { error: `Too many failed attempts. Try again in ${retryInMinutes} minute(s).` };
    }

    return { error: "Invalid email or password" };
  }

  clearAdminLoginFailures(identifier);
  await setAdminSession();
  redirect("/");
}

export async function logoutAction(): Promise<void> {
  await clearAdminSession();
  redirect("/login");
}

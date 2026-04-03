"use server";

import {
  verifyAdminCredentials,
  setAdminSession,
  clearAdminSession,
} from "@/lib/auth";
import { redirect } from "next/navigation";

export async function loginAction(
  _prevState: { error: string } | null,
  formData: FormData
): Promise<{ error: string } | null> {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  if (!email || !password) {
    return { error: "Email and password are required" };
  }

  const isValid = verifyAdminCredentials(email, password);

  if (!isValid) {
    return { error: "Invalid email or password" };
  }

  setAdminSession();
  redirect("/");
}

export async function logoutAction(): Promise<void> {
  clearAdminSession();
  redirect("/login");
}

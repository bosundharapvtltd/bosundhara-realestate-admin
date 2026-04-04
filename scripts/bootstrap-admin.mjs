import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const cwd = process.cwd();

function applyEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return;
  }

  const raw = fs.readFileSync(filePath, "utf8");
  const lines = raw.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const separatorIndex = line.indexOf("=");
    if (separatorIndex <= 0) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    let value = line.slice(separatorIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

applyEnvFile(path.join(cwd, ".env.local"));
applyEnvFile(path.join(cwd, ".env"));

const adminEmail = requiredEnv("ADMIN_EMAIL").toLowerCase();
const adminPassword = requiredEnv("ADMIN_PASSWORD");
const adminFullName = (process.env.ADMIN_FULL_NAME || "Admin").trim() || "Admin";
const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL");
const serviceRoleKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

async function findAuthUserByEmail(email) {
  const perPage = 200;
  let page = 1;

  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw new Error(`Failed to list auth users: ${error.message}`);
    }

    const users = data?.users || [];
    const found = users.find((user) => user.email?.toLowerCase() === email);
    if (found) {
      return found;
    }

    if (users.length < perPage) {
      break;
    }

    page += 1;
  }

  return null;
}

async function ensureAuthAdminUser() {
  const existing = await findAuthUserByEmail(adminEmail);

  if (existing) {
    const { data, error } = await supabase.auth.admin.updateUserById(existing.id, {
      password: adminPassword,
      email_confirm: true,
      user_metadata: {
        ...(existing.user_metadata || {}),
        full_name: adminFullName,
        role: "admin",
      },
    });

    if (error || !data.user) {
      throw new Error(`Failed to update auth admin user: ${error?.message || "unknown error"}`);
    }

    return data.user;
  }

  const { data, error } = await supabase.auth.admin.createUser({
    email: adminEmail,
    password: adminPassword,
    email_confirm: true,
    user_metadata: {
      full_name: adminFullName,
      role: "admin",
    },
  });

  if (error || !data.user) {
    throw new Error(`Failed to create auth admin user: ${error?.message || "unknown error"}`);
  }

  return data.user;
}

async function ensureAdminProfile(authUserId) {
  const { data: existingByEmail, error: findError } = await supabase
    .from("users")
    .select("id")
    .eq("email", adminEmail)
    .maybeSingle();

  if (findError) {
    throw new Error(`Failed to query users table: ${findError.message}`);
  }

  const userId = existingByEmail?.id || authUserId;

  const { error: upsertError } = await supabase.from("users").upsert(
    {
      id: userId,
      email: adminEmail,
      full_name: adminFullName,
      role: "admin",
    },
    { onConflict: "id" }
  );

  if (upsertError) {
    throw new Error(`Failed to upsert admin profile in users table: ${upsertError.message}`);
  }

  return userId;
}

async function main() {
  console.log("[admin-bootstrap] Ensuring authorized admin user from .env.local");

  const authUser = await ensureAuthAdminUser();
  const profileUserId = await ensureAdminProfile(authUser.id);

  console.log("[admin-bootstrap] Success");
  console.log(`[admin-bootstrap] ADMIN_EMAIL=${adminEmail}`);
  console.log(`[admin-bootstrap] AUTH_USER_ID=${authUser.id}`);
  console.log(`[admin-bootstrap] USERS_TABLE_ID=${profileUserId}`);

  if (authUser.id !== profileUserId) {
    console.log(
      "[admin-bootstrap] Note: users.id differs from auth user id because an existing user row for this email was reused."
    );
  }
}

main().catch((error) => {
  console.error("[admin-bootstrap] Failed:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

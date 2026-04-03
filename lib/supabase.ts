import { createClient } from "@supabase/supabase-js";

/**
 * Service-role Supabase client — bypasses RLS.
 * Admin panel uses this for all operations since we've verified admin credentials via session.
 */
export const supabaseAdmin = typeof window === "undefined" && process.env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
        global: {
          fetch: (...args) => {
            return fetch(args[0], {
              ...args[1],
              cache: "no-store",
              // Removing keepalive due to some Next.js bug with Undici timeout
            });
          },
        },
      }
    )
  : ({} as any);

/**
 * Browser-side Supabase client (anon key, for storage uploads from client components).
 */
export const createBrowserClient = () => {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
};

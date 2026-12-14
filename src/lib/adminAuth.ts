import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

/**
 * Whether the current request comes from the signed-in admin.
 *
 * The middleware already keeps everyone else out of /admin, but a server
 * action is a public endpoint in its own right, so anything that writes with
 * the service role key checks again here rather than trusting the route.
 * Mirrors the rule in src/middleware.ts.
 */
export async function isAdminRequest(): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return false;
  try {
    const store = await cookies();
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => store.getAll(),
        // Refreshing the session cookie is the middleware's job.
        setAll: () => {},
      },
    });
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;
    const adminEmail = process.env.ADMIN_EMAIL;
    return !adminEmail || user.email === adminEmail;
  } catch {
    return false;
  }
}

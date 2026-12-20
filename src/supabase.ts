// Supabase Google login wiring (prepared, env-gated).
//
// Guest mode is the default and unlocks every feature; nothing in the
// app depends on Supabase. Real Google login activates only when both
// build-time env vars are set on Cloudflare Pages:
//   VITE_SUPABASE_URL        e.g. https://<project>.supabase.co
//   VITE_SUPABASE_ANON_KEY   the project's anon/public key
// (see .env.example + supabase-schema.sql). Until then the Google
// button honestly reports that login is not switched on yet, and all
// per-user data stays on-device (localStorage/IndexedDB).
//
// The Supabase client is dynamically imported so it never weighs down
// the initial bundle for guest users.

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export function supabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

async function client() {
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(SUPABASE_URL as string, SUPABASE_ANON_KEY as string);
}

export async function signInWithGoogle(): Promise<{ ok: boolean; message: string }> {
  if (!supabaseConfigured()) {
    return {
      ok: false,
      message: "Google লগইন এখনো চালু হয়নি — আপাতত গেস্ট মোডে চালাও, সব ফিচারই চলবে।",
    };
  }
  try {
    const supabase = await client();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + "/" },
    });
    if (error) throw error;
    return { ok: true, message: "" }; // browser redirects to Google
  } catch {
    return { ok: false, message: "Google লগইন শুরু করা যায়নি — গেস্ট মোডে চালাও।" };
  }
}

/** Email of the current Supabase session, or null (guest/local mode). */
export async function currentSupabaseEmail(): Promise<string | null> {
  if (!supabaseConfigured()) return null;
  try {
    const supabase = await client();
    const { data } = await supabase.auth.getSession();
    return data.session?.user?.email ?? null;
  } catch {
    return null;
  }
}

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

let clientPromise: Promise<ReturnType<typeof import("@supabase/supabase-js").createClient>> | null = null;
function client() {
  if (!clientPromise) {
    clientPromise = import("@supabase/supabase-js").then(({ createClient }) =>
      createClient(SUPABASE_URL as string, SUPABASE_ANON_KEY as string));
  }
  return clientPromise;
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
  // Guests must not download/parse the Supabase chunk on every start:
  // only load it when returning from Google OAuth or a session exists.
  try {
    const hasToken = window.location.hash.includes("access_token");
    const hasSession = Object.keys(localStorage).some((k) => k.startsWith("sb-") && k.endsWith("-auth-token"));
    if (!hasToken && !hasSession) return null;
  } catch { return null; }
  try {
    const supabase = await client();
    const { data } = await supabase.auth.getSession();
    return data.session?.user?.email ?? null;
  } catch {
    return null;
  }
}

/** Google account identity (name/photo/email) for Profile auto-set. */
export async function currentGoogleUser(): Promise<{ email: string; name: string; photo: string } | null> {
  if (!supabaseConfigured()) return null;
  try {
    const hasToken = window.location.hash.includes("access_token");
    const hasSession = Object.keys(localStorage).some((k) => k.startsWith("sb-") && k.endsWith("-auth-token"));
    if (!hasToken && !hasSession) return null;
  } catch { return null; }
  try {
    const supabase = await client();
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user?.email) return null;
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const name = typeof meta.full_name === "string" ? meta.full_name
      : typeof meta.name === "string" ? meta.name : "";
    const photo = typeof meta.avatar_url === "string" ? meta.avatar_url
      : typeof meta.picture === "string" ? meta.picture : "";
    return { email: user.email, name, photo };
  } catch {
    return null;
  }
}

export async function signOutGoogle(): Promise<void> {
  if (!supabaseConfigured()) return;
  try {
    const supabase = await client();
    await supabase.auth.signOut();
  } catch { /* local sign-out still applies */ }
}

/** Subscribe to Google sign-in state; fires on OAuth return + restore. */
export async function onGoogleAuthChange(
  cb: (u: { email: string; name: string; photo: string } | null) => void,
): Promise<() => void> {
  if (!supabaseConfigured()) return () => {};
  try {
    const hasToken = window.location.hash.includes("access_token") || window.location.search.includes("code=");
    const hasSession = Object.keys(localStorage).some((k) => k.startsWith("sb-") && k.endsWith("-auth-token"));
    if (!hasToken && !hasSession) return () => {};
  } catch { return () => {}; }
  try {
    const supabase = await client();
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      if (!user?.email) { cb(null); return; }
      const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
      cb({
        email: user.email,
        name: typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : "",
        photo: typeof meta.avatar_url === "string" ? meta.avatar_url : typeof meta.picture === "string" ? meta.picture : "",
      });
    });
    return () => data.subscription.unsubscribe();
  } catch { return () => {}; }
}

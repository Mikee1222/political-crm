import { createBrowserClient } from "@supabase/ssr";

let client: ReturnType<typeof createBrowserClient> | null = null;

/** Singleton browser Supabase client — reuse across the SPA. */
export function getSupabaseBrowserClient() {
  if (!client) {
    client = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );
  }
  return client;
}

/** @deprecated Prefer getSupabaseBrowserClient — kept for existing imports. */
export function createClient() {
  return getSupabaseBrowserClient();
}

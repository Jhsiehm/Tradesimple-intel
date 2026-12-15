import { createClient } from "@supabase/supabase-js";

// Publishable client configuration. RLS, never key secrecy, protects account data.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || "https://rnezvufjekmamrzinvuw.supabase.co",
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_o9jGp_UEwR6sYWHKTLpzPQ_SixOxDJP",
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } },
);

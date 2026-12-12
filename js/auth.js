import { getSupabase, isSupabaseConfigured } from "./supabase.js";

/**
 * Direct-access mode (no login screen).
 * Verifies Supabase is configured and returns the owner workspace context.
 */
export async function requireAuth() {
  if (!isSupabaseConfigured() && !window.__TEST_SUPABASE__) {
    return {
      configured: false,
      user: null,
      profile: { full_name: "Business Owner", role: "owner" },
    };
  }

  getSupabase();
  return {
    configured: true,
    user: null,
    profile: { full_name: "Business Owner", role: "owner" },
  };
}

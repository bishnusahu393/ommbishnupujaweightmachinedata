import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./config.js";

/**
 * Checks whether the user has configured real Supabase credentials in js/config.js.
 */
export function isSupabaseConfigured() {
  return (
    typeof SUPABASE_URL === "string" &&
    SUPABASE_URL.startsWith("https://") &&
    !SUPABASE_URL.includes("YOUR_SUPABASE_PROJECT_URL") &&
    typeof SUPABASE_PUBLISHABLE_KEY === "string" &&
    SUPABASE_PUBLISHABLE_KEY.length > 20 &&
    !SUPABASE_PUBLISHABLE_KEY.includes("YOUR_SUPABASE_PUBLISHABLE_KEY")
  );
}

let supabaseClient = null;

/**
 * Returns the initialized Supabase client instance (or null if not configured).
 * Supports test-time injection via window.__TEST_SUPABASE__ ONLY in automated tests.
 */
export function getSupabase() {
  if (window.__TEST_SUPABASE__) {
    return window.__TEST_SUPABASE__;
  }
  if (!isSupabaseConfigured()) {
    return null;
  }
  if (!supabaseClient) {
    if (!window.supabase || typeof window.supabase.createClient !== "function") {
      throw new Error("Supabase SDK failed to load. Please check your internet connection.");
    }
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return supabaseClient;
}

/**
 * Translates raw Supabase/PostgreSQL errors into friendly messages for non-technical users.
 */
export function friendlyErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  if (!error) return fallback;
  const raw = typeof error === "string" ? error : (error.message || error.error_description || "");
  if (!raw) return fallback;

  if (raw.includes("INSUFFICIENT_STOCK:")) {
    return raw.split("INSUFFICIENT_STOCK:")[1].trim();
  }
  if (raw.includes("INVALID_INPUT:")) {
    return raw.split("INVALID_INPUT:")[1].trim();
  }
  if (raw.includes("INVALID_STATE:")) {
    return raw.split("INVALID_STATE:")[1].trim();
  }
  if (raw.includes("UNAUTHORIZED:")) {
    return "Your session has expired. Please sign in again.";
  }
  if (raw.includes("NOT_FOUND:")) {
    return raw.split("NOT_FOUND:")[1].trim();
  }
  if (raw.toLowerCase().includes("invalid login credentials")) {
    return "Incorrect email or password. Please try again.";
  }
  if (raw.toLowerCase().includes("duplicate key") || raw.toLowerCase().includes("already exists")) {
    return "This record already exists. Duplicate entries are not allowed.";
  }
  if (raw.toLowerCase().includes("network") || raw.toLowerCase().includes("failed to fetch")) {
    return "Cannot reach Supabase. Please check your internet connection and Supabase settings.";
  }
  return fallback;
}

// Server-side Supabase Auth verification helper.
// Uses SUPABASE_URL + public anon/publishable key only for password sign-in,
// and keeps SUPABASE_SERVICE_ROLE_KEY strictly server-side (never returned to clients).

export function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const publishableKey =
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  return {
    configured: Boolean(url && publishableKey),
    hasServiceRole: Boolean(url && serviceRoleKey),
    url,
    publishableKey,
    serviceRoleKey,
  };
}

/**
 * Attempts server-side authentication via Supabase Auth REST API.
 * Returns:
 * - { ok: true, user } when credentials are valid in Supabase Auth
 * - { ok: false, reason: 'invalid_credentials' | 'not_configured' | 'network_error', message }
 */
export async function verifyViaSupabaseAuth(email, password) {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) {
    return { ok: false, reason: 'not_configured', message: 'Supabase Auth is not configured in environment.' };
  }
  try {
    const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: cfg.publishableKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        reason: 'invalid_credentials',
        message: data?.error_description || data?.msg || 'Invalid email or password in Supabase Auth.',
      };
    }
    return {
      ok: true,
      accessToken: data.access_token,
      user: data.user,
      appRole: data.user?.app_metadata?.role || null,
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'network_error',
      message: `Supabase Auth unreachable: ${err.message}`,
    };
  }
}

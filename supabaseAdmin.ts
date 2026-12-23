import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;

export function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const rawServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const serviceKey =
    rawServiceKey && rawServiceKey !== 'YOUR_SUPABASE_SERVICE_ROLE_SECRET_KEY' ? rawServiceKey : '';
  const rawAnonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const anonKey =
    rawAnonKey && rawAnonKey !== 'YOUR_SUPABASE_ANON_PUBLIC_KEY' ? rawAnonKey : '';
  return { url, serviceKey, anonKey };
}

export function isSupabaseServerConfigured(): boolean {
  const { url, serviceKey } = getSupabaseConfig();
  if (!url || !serviceKey || !url.startsWith('https://') || url.includes('YOUR_PROJECT_ID')) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function getSupabaseAdmin(): SupabaseClient {
  const { url, serviceKey } = getSupabaseConfig();
  if (!isSupabaseServerConfigured()) {
    throw new Error(
      'Supabase server credentials are not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.'
    );
  }
  if (!cachedClient) {
    cachedClient = createClient(url, serviceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return cachedClient;
}

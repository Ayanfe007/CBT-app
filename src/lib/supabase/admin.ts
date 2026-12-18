import 'server-only';
import { createClient } from '@supabase/supabase-js';

function requireServerEnv(name: 'NEXT_PUBLIC_SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY'): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable ${name} for the server-side Supabase client.`);
  }
  return value;
}

// This application accesses Supabase through server-side API routes only. Never
// expose this service-role client or its key to browser/client components.
const supabaseUrl = requireServerEnv('NEXT_PUBLIC_SUPABASE_URL');
const serviceRoleKey = requireServerEnv('SUPABASE_SERVICE_ROLE_KEY');

export const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

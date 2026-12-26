import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function requireServerEnv(name: 'NEXT_PUBLIC_SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY'): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable ${name} for the server-side Supabase client.`);
  }
  return value;
}

let client: SupabaseClient<any> | null = null;

// Create the service-role client only when a server request first uses it.
// Never expose this client or its key to browser/client components.
export function getSupabaseAdmin(): SupabaseClient<any> {
  if (!client) {
    const supabaseUrl = requireServerEnv('NEXT_PUBLIC_SUPABASE_URL');
    const serviceRoleKey = requireServerEnv('SUPABASE_SERVICE_ROLE_KEY');
    client = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

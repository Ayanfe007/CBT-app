import { createHmac } from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

export interface DatabaseRateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

function hashIdentity(identity: string): string {
  const secret = process.env.RATE_LIMIT_HMAC_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('RATE_LIMIT_HMAC_SECRET must be configured with at least 32 characters.');
  }
  return createHmac('sha256', secret)
    .update(`cbt-rate-limit-v1\u0000${identity}`)
    .digest('hex');
}

/**
 * Calls the PostgreSQL atomic limiter. Only an HMAC digest reaches the database;
 * IP addresses and email addresses are not stored in the limiter table.
 */
export async function consumeDatabaseRateLimit(input: {
  identity: string;
  maxRequests: number;
  windowSeconds: number;
}): Promise<DatabaseRateLimitResult> {
  const keyHash = hashIdentity(input.identity);
  const { data, error } = await getSupabaseAdmin().rpc('consume_rate_limit', {
    p_key_hash: keyHash,
    p_max_requests: input.maxRequests,
    p_window_seconds: input.windowSeconds,
  });

  if (error) {
    // Authentication routes should fail closed if shared limiting is unavailable.
    throw new Error('Rate-limit service is unavailable.');
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.allowed !== 'boolean' || !row.reset_at) {
    throw new Error('Rate-limit service returned an invalid response.');
  }

  return {
    allowed: row.allowed,
    remaining: Number(row.remaining ?? 0),
    resetAt: Date.parse(String(row.reset_at)),
  };
}

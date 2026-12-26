import { jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { PROFILE_SESSION_COOKIE } from './cookie';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

let secretCache: Uint8Array | null = null;

function getSecret(): Uint8Array {
  if (!secretCache) {
    const secret = process.env.SESSION_SECRET;
    if (!secret || secret.length < 32) {
      throw new Error('SESSION_SECRET must be configured with at least 32 characters.');
    }
    secretCache = new TextEncoder().encode(secret);
  }
  return secretCache;
}

export interface VerifiedProfileSession {
  profileId: string;
  role: 'student' | 'admin';
  sessionVersion: number;
}

/**
 * Verifies the signed cookie and then checks current role, active state, and
 * session version against PostgreSQL. JWT claims alone never authorize access.
 */
export async function getVerifiedProfileSession(
  expectedRole?: 'student' | 'admin'
): Promise<VerifiedProfileSession | null> {
  const token = (await cookies()).get(PROFILE_SESSION_COOKIE)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, getSecret(), { algorithms: ['HS256'] });
    const profileId = payload.sub;
    const role = payload.role;
    const sessionVersion = payload.sv;

    if (
      typeof profileId !== 'string' ||
      (role !== 'student' && role !== 'admin') ||
      !Number.isInteger(sessionVersion) ||
      (expectedRole && role !== expectedRole)
    ) {
      return null;
    }

    const { data: profile, error } = await getSupabaseAdmin()
      .from('profiles')
      .select('id, role, is_active, session_version')
      .eq('id', profileId)
      .maybeSingle();

    if (
      error ||
      !profile ||
      profile.is_active !== true ||
      profile.role !== role ||
      profile.session_version !== sessionVersion
    ) {
      return null;
    }

    return {
      profileId,
      role,
      sessionVersion: sessionVersion as number,
    };
  } catch {
    return null;
  }
}

export async function verifyAdminSession(): Promise<boolean> {
  return Boolean(await getVerifiedProfileSession('admin'));
}

export type StudentSession = { studentId: string };

export async function verifyStudentSession(): Promise<StudentSession | null> {
  const session = await getVerifiedProfileSession('student');
  return session ? { studentId: session.profileId } : null;
}

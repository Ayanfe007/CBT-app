import { SignJWT } from 'jose';
import { cookies } from 'next/headers';
import {
  PROFILE_SESSION_COOKIE,
  STUDENT_SESSION_COOKIE,
  ADMIN_SESSION_COOKIE,
  cookieOptions,
} from './cookie';

let SECRET: Uint8Array | null = null;

function getSecret(): Uint8Array {
  if (!SECRET) {
    if (!process.env.SESSION_SECRET) {
      throw new Error('SESSION_SECRET is required');
    }
    SECRET = new TextEncoder().encode(process.env.SESSION_SECRET);
  }
  return SECRET;
}

export async function createProfileSession(input: {
  profileId: string;
  role: 'student' | 'admin';
  sessionVersion: number;
}) {
  if (!Number.isInteger(input.sessionVersion) || input.sessionVersion < 0) {
    throw new Error('Invalid profile session version.');
  }
  const lifetimeSeconds = input.role === 'admin' ? 60 * 60 * 8 : 60 * 60 * 12;
  const token = await new SignJWT({ role: input.role, sv: input.sessionVersion })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(input.profileId)
    .setIssuedAt()
    .setExpirationTime(`${lifetimeSeconds}s`)
    .sign(getSecret());

  const cookieStore = await cookies();
  cookieStore.set(PROFILE_SESSION_COOKIE, token, cookieOptions(lifetimeSeconds));
  // Prevent an older claim-only cookie from being mistaken for the active session.
  cookieStore.set(ADMIN_SESSION_COOKIE, '', { ...cookieOptions(0), maxAge: 0 });
  cookieStore.set(STUDENT_SESSION_COOKIE, '', { ...cookieOptions(0), maxAge: 0 });
}

export async function createAdminSession() {
  const token = await new SignJWT({ role: 'admin' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getSecret());

  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SESSION_COOKIE, token, cookieOptions(60 * 60 * 24 * 7));
}

export async function createStudentSession(studentId: string) {
  const token = await new SignJWT({ role: 'student', sub: studentId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(getSecret());

  const cookieStore = await cookies();
  cookieStore.set(STUDENT_SESSION_COOKIE, token, cookieOptions(60 * 60 * 12));
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.set(PROFILE_SESSION_COOKIE, '', { ...cookieOptions(0), maxAge: 0 });
  cookieStore.set(ADMIN_SESSION_COOKIE, '', { ...cookieOptions(0), maxAge: 0 });
  cookieStore.set(STUDENT_SESSION_COOKIE, '', { ...cookieOptions(0), maxAge: 0 });
}

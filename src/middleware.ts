import { NextResponse, type NextRequest } from 'next/server';
import { jwtVerify } from 'jose';
import { PROFILE_SESSION_COOKIE } from '@/lib/auth/cookie';

let secretCache: Uint8Array | null = null;

function getSecret(): Uint8Array {
  if (!secretCache) {
    const secret = process.env.SESSION_SECRET;
    if (!secret || secret.length < 32) return new Uint8Array();
    secretCache = new TextEncoder().encode(secret);
  }
  return secretCache;
}

async function verifyProfileToken(token: string | undefined) {
  if (!token) return null;
  const secret = getSecret();
  if (secret.length === 0) return null;

  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
    if (
      typeof payload.sub !== 'string' ||
      (payload.role !== 'student' && payload.role !== 'admin') ||
      !Number.isInteger(payload.sv)
    ) {
      return null;
    }
    return { role: payload.role as 'student' | 'admin' };
  } catch {
    return null;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Retire the public legacy admin surface regardless of cookie state.
  if (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/api/admin' ||
    pathname.startsWith('/api/admin/')
  ) {
    return new NextResponse(null, { status: 404 });
  }

  // Edge middleware never imports or calls the service-role Supabase client.
  // Protected page loaders and every API handler perform the DB-backed check.
  if (
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/favicon.ico') ||
    pathname.startsWith('/api/')
  ) {
    return NextResponse.next();
  }

  const profile = await verifyProfileToken(
    request.cookies.get(PROFILE_SESSION_COOKIE)?.value
  );
  const isStudent = profile?.role === 'student';

  const isStudentArea =
    pathname === '/dashboard' ||
    pathname.startsWith('/test/') ||
    pathname.startsWith('/result/');


  if (isStudentArea && !isStudent) {
    return NextResponse.redirect(
      new URL(`/login?redirect=${encodeURIComponent(pathname)}`, request.url)
    );
  }

  if (pathname === '/login' && isStudent) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/api/admin/:path*',
    '/dashboard/:path*',
    '/test/:path*',
    '/result/:path*',
    '/login',
  ],
};

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // รวมหน้าเข้าสู่ระบบมาที่ /login เพียงจุดเดียว (การตรวจสอบสิทธิ์และ session แยกรายแท็บทำงานผ่าน AuthContext + sessionStorage)
  if (pathname === '/' || pathname === '/admin/login') {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  return NextResponse.next();
}

// กำหนด Path ที่ต้องการให้ Middleware ทำงาน
export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public (public assets like logos)
     */
    '/((?!api|_next/static|_next/image|favicon.ico|picture|.*\\.svg).*)',
  ],
};

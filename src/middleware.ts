import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isLoggedIn = request.cookies.get('isLoggedIn')?.value === 'true';
  const userRole = request.cookies.get('userRole')?.value;

  const publicPaths = ['/login', '/forget-password', '/admin/login'];
  const isPublicPage = publicPaths.includes(pathname);
  const isAdminPath = pathname.startsWith('/admin');

  // ส่งต่อเส้นทาง /register ไปยังหน้าลงทะเบียนสำหรับ Admin
  if (pathname === '/register') {
    if (userRole === 'admin') {
      return NextResponse.redirect(new URL('/admin/register', request.url));
    }
    return NextResponse.redirect(new URL('/admin/login', request.url));
  }

  // ส่งต่อหน้าแรกสุด (/) ไปยังแดชบอร์ดทันทีหากล็อกอินอยู่แล้ว ป้องกันการกระพริบผ่านหน้า login
  if (pathname === '/') {
    if (isLoggedIn) {
      if (userRole === 'admin') {
        return NextResponse.redirect(new URL('/admin/dashboard', request.url));
      }
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // 1. ถ้าไม่ได้ล็อกอิน และพยายามเข้าหน้าที่ไม่ใช่หน้าสาธารณะ
  if (!isLoggedIn && !isPublicPage) {
    if (isAdminPath) {
      return NextResponse.redirect(new URL('/admin/login', request.url));
    }
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // 2. ถ้าล็อกอินแล้ว
  if (isLoggedIn) {
    // พยายามเข้าหน้า login ให้เด้งไปหน้าหลักตาม Role
    if (isPublicPage) {
      if (userRole === 'admin') {
        return NextResponse.redirect(new URL('/admin/dashboard', request.url));
      }
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }

    // Admin พยายามเข้าหน้า Owner
    if (userRole === 'admin' && !isAdminPath && pathname !== '/profile') {
      return NextResponse.redirect(new URL('/admin/dashboard', request.url));
    }

    // Owner พยายามเข้าหน้า Admin
    if (userRole === 'owner' && isAdminPath) {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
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

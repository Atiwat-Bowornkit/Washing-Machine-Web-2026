'use client';

import { usePathname } from 'next/navigation';
import NavbarLayout from './navbar_layout';
import LoadingSpinner from './LoadingSpinner';
import { useAuth } from '@/services/AuthContext';

export default function NavbarLayoutWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { loading, user, ownerData, adminData, isLoggingOut } = useAuth();
  const isAuthPage = ['/login', '/admin/login', '/forget-password', '/register'].includes(pathname);
  const isAdminPath = pathname.startsWith('/admin');

  // ไม่แสดง NavbarLayout (Sidebar) ในหน้าเข้าสู่ระบบ / ลืมรหัสผ่าน และไม่ unmount หน้า auth เพื่อรักษา error state
  if (isAuthPage && !isLoggingOut) {
    return <>{children}</>;
  }

  // แสดงหน้าโหลดจนกว่าจะตรวจ session ของแท็บนี้เสร็จ และป้องกันหน้าเนื้อหาแวบขึ้นมาเมื่อไม่มีสิทธิ์หรืออยู่ระหว่างส่งไป /login
  if (
    loading ||
    isLoggingOut ||
    !user ||
    (!ownerData && !adminData) ||
    (isAdminPath && !adminData) ||
    (!isAdminPath && adminData && pathname !== '/profile')
  ) {
    return <LoadingSpinner fullScreen label="กำลังโหลด..." />;
  }

  return (
    <NavbarLayout>
      {children}
    </NavbarLayout>
  );
}

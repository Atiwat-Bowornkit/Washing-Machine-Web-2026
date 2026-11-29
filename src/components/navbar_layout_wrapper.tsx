'use client';

import { usePathname } from 'next/navigation';
import NavbarLayout from './navbar_layout';
import LoadingSpinner from './LoadingSpinner';
import { useAuth } from '@/services/AuthContext';

export default function NavbarLayoutWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { loading, user, ownerData, adminData, isLoggingOut } = useAuth();
  const isAuthPage = ['/login', '/admin/login', '/forget-password', '/register'].includes(pathname);

  // ไม่แสดง NavbarLayout (Sidebar) ในหน้าเข้าสู่ระบบ / สมัครสมาชิก และไม่ unmount หน้า auth เพื่อรักษา error state ระหว่างตรวจสอบสิทธิ์
  if (isAuthPage && !isLoggingOut) {
    return <>{children}</>;
  }

  // แสดงหน้าจอโหลดทั้งช่วงโหลดเริ่มต้นและช่วงออกจากระบบ
  if (loading || isLoggingOut) {
    return <LoadingSpinner fullScreen label="กำลังโหลด..." />;
  }

  if (!user || (!ownerData && !adminData)) {
    return <>{children}</>;
  }

  return (
    <NavbarLayout>
      {children}
    </NavbarLayout>
  );
}

'use client';

import { usePathname } from 'next/navigation';
import NavbarLayout from './navbar_layout';
import { useAuth } from '@/services/AuthContext';

export default function NavbarLayoutWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { loading, user, isLoggingOut } = useAuth();
  
  // แสดงหน้าจอโหลดเดียวกับตอนเข้าสู่ระบบ ทั้งช่วงโหลดเริ่มต้นและช่วงออกจากระบบ
  if (loading || isLoggingOut) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '100vh', backgroundColor: '#f8fafc' }}>
        <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: '32px', color: '#3b82f6', marginBottom: '12px' }}></i>
        <span style={{ fontSize: '14px', color: '#64748b', fontWeight: '500' }}>กำลังโหลด...</span>
      </div>
    );
  }

  // ไม่แสดง NavbarLayout (Sidebar) ในหน้าเข้าสู่ระบบ / สมัครสมาชิก หรือเมื่อยังไม่มี User session
  const isAuthPage = ['/login', '/admin/login', '/forget-password', '/register'].includes(pathname);
  if (isAuthPage || !user) {
    return <>{children}</>;
  }

  return (
    <NavbarLayout>
      {children}
    </NavbarLayout>
  );
}

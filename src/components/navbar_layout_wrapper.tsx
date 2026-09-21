'use client';

import { usePathname } from 'next/navigation';
import NavbarLayout from './navbar_layout';
import { useAuth } from '@/services/AuthContext';

export default function NavbarLayoutWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { loading } = useAuth();
  
  if (loading) {
    return <div className="loading-screen" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>กำลังโหลด...</div>;
  }

  // ถ้าอยู่ที่หน้า Login ไม่ต้องแสดง NavbarLayout (Sidebar)
  if (pathname === '/login') {
    return <>{children}</>;
  }

  return (
    <NavbarLayout>
      {children}
    </NavbarLayout>
  );
}

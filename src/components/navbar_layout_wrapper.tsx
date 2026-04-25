'use client';

import { usePathname } from 'next/navigation';
import NavbarLayout from './navbar_layout';

export default function NavbarLayoutWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  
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

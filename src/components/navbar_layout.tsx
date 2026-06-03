'use client';

import Link from 'next/link';
import './styles/Navbar.css';
import { logoutUser } from '@/services/auth';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/services/AuthContext';
import React from 'react';

interface NavbarLayoutProps {
  children: React.ReactNode;
}

export default function NavbarLayout({ children }: NavbarLayoutProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, ownerData, adminData, isAdmin } = useAuth();

  const handleLogout = async () => {
    if (window.confirm("คุณต้องการออกจากระบบใช่หรือไม่?")) {
      try {
        await logoutUser();
        router.push('/login');
      } catch (error) {
        console.error("Logout Error:", error);
        alert("เกิดข้อผิดพลาดในการออกจากระบบ");
      }
    }
  };

  const ownerMenuItems = [
    { name: 'Dashboard', path: '/dashboard', icon: 'fa-chart-pie' },
    { name: 'Report', path: '/report', icon: 'fa-circle-exclamation' },
    { name: 'History Usage', path: '/history_usage', icon: 'fa-history' },
    { name: 'Washer Info', path: '/washer-info', icon: 'fa-screwdriver-wrench' },
    { name: 'Profile', path: '/profile', icon: 'fa-user' },
  ];

  const adminMenuItems = [
    { name: 'Admin Home', path: '/admin/dashboard', icon: 'fa-gauge-high' },
    { name: 'Manage Admins', path: '/admin/admins', icon: 'fa-user-shield' },
    { name: 'Manage Owners', path: '/admin/owners', icon: 'fa-users' },
    { name: 'Manage Dorms', path: '/admin/dorms', icon: 'fa-building' },
    { name: 'Manage Washers', path: '/admin/washers', icon: 'fa-soap' },
    { name: 'Profile', path: '/profile', icon: 'fa-user' },
  ];

  const menuItems = isAdmin ? adminMenuItems : ownerMenuItems;
  const displayName = isAdmin ? (adminData?.Admin_name || "Admin") : (ownerData?.Owner_name || "Owner");

  return (
    <div className="layoutContainer">

      {/* แถบเมนูด้านซ้าย (Sidebar) */}
      <aside className="sidebar">
        <div className="logoArea">
          <div className="logoText">
            <i className="fa-solid fa-water" style={{color: '#3b82f6'}}></i>
            <span>{isAdmin ? 'ADMIN' : 'OWNER'}</span>
          </div>
        </div>

        <ul className="navLinks">
          {menuItems.map((item) => (
            <li key={item.path}>
              <Link href={item.path} className={pathname === item.path ? 'active' : ''}>
                <i className={`fa-solid ${item.icon}`} style={{width: '24px', marginRight: '10px'}}></i>
                {item.name}
              </Link>
            </li>
          ))}
        </ul>

        <div className="logoutContainer">
          <button className="logoutBtn" onClick={handleLogout}>
            <i className="fa-solid fa-right-from-bracket"></i>
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* พื้นที่เนื้อหาหลักด้านขวา */}
      <div className="mainWrapper">

        {/* แถบเมนูด้านบน (Top Navbar) */}
        <header className="topNavbar">
          <div className="navIcons">
            <span style={{ marginRight: '12px', fontSize: '14px', fontWeight: '600', color: '#64748b' }}>
              {displayName}
            </span>
            <Link href="/profile" className="nav-profile-link">
              <img 
                src={user?.photoURL || "https://ui-avatars.com/api/?name=" + displayName + "&background=random&size=40"} 
                alt="Profile"
                className="nav-avatar"
              />
            </Link>
          </div>
        </header>

        {/* พื้นที่สำหรับแสดงเนื้อหาของแต่ละหน้า */}
        <main className="contentArea">
          {children}
        </main>

      </div>
    </div>
  );
}

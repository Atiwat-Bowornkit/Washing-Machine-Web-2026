'use client';

import Link from 'next/link';
import './styles/Navbar.css';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/services/AuthContext';
import React from 'react';

interface NavbarLayoutProps {
  children: React.ReactNode;
}

export default function NavbarLayout({ children }: NavbarLayoutProps) {
  const pathname = usePathname();
  const { user, ownerData, adminData, isAdmin, logout } = useAuth();

  const ownerMenuItems = [
    { name: 'Dashboard', path: '/dashboard', icon: 'fa-chart-pie' },
    { name: 'Washer Info', path: '/washer-info', icon: 'fa-screwdriver-wrench' },
    { name: 'Utility Usage', path: '/utility-usage', icon: 'fa-bolt' },
    { name: 'Report', path: '/report', icon: 'fa-circle-exclamation' },
    { name: 'History Usage', path: '/history_usage', icon: 'fa-history' },
    { name: 'Profile', path: '/profile', icon: 'fa-user' },
  ];

  const adminMenuItems = [
    { name: 'Admin Dashboard', path: '/admin/dashboard', icon: 'fa-gauge-high' },
    { name: 'Manage Admins', path: '/admin/admins', icon: 'fa-user-shield' },
    { name: 'Profile', path: '/admin/profile', icon: 'fa-user' },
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
          <button className="logoutBtn" onClick={logout}>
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
            <span className="nav-user-name">
              {displayName}
            </span>
            <Link href={isAdmin ? "/admin/profile" : "/profile"} className="nav-profile-link" title="คลิกเพื่อดูข้อมูลโปรไฟล์">
              <img 
                src={(ownerData as any)?.Owner_image_url || (adminData as any)?.Admin_image_url || (ownerData as any)?.photoURL || user?.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=random&size=80`} 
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

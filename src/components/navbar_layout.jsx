import Link from 'next/link';
import './styles/Navbar.css';
import { logoutUser } from '@/services/auth';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/services/AuthContext';

export default function NavbarLayout({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, ownerData } = useAuth();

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

  const menuItems = [
    { name: 'Dashboard', path: '/dashboard', icon: 'fa-chart-pie' },
    { name: 'Report', path: '/Report_', icon: 'fa-circle-exclamation' },
    { name: 'History Usage', path: '/history_usage', icon: 'fa-history' },
    { name: 'Washer Info', path: '/washer-info', icon: 'fa-screwdriver-wrench' },
    { name: 'Profile', path: '/profile', icon: 'fa-user' },
  ];

  return (
    <div className="layoutContainer">

      {/* แถบเมนูด้านซ้าย (Sidebar) */}
      <aside className="sidebar">
        <div className="logoArea">
          <div className="logoText">
            <i className="fa-solid fa-water" style={{color: '#3b82f6'}}></i>
            <span>OWNER</span>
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
            <Link href="/profile" className="nav-profile-link">
              <img 
                src={user?.photoURL || "https://ui-avatars.com/api/?name=" + (ownerData?.Owner_name || "Owner") + "&background=random&size=40"} 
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
import Link from 'next/link';
import './styles/Navbar.css';
import { logoutUser } from '@/services/auth';
import { useRouter } from 'next/navigation';

export default function NavbarLayout({ children }) {
  const router = useRouter();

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

  return (
    <div className="layoutContainer">
      
      {/* แถบเมนูด้านซ้าย (Sidebar) */}
      <aside className="sidebar">
        <div className="logoArea">
          <span className="logoText">LOGO</span>
        </div>
        
        {/* ใช้ Link แทน a href */}
        <ul className="navLinks">
          <li><Link href="/dashboard">Dashboard</Link></li>
          <li><Link href="/Report_">Report</Link></li>
          <li><Link href="/history_usage">History Usage</Link></li>
          <li><Link href="/washer-info">Washer Info</Link></li>
          <li><Link href="/profile">Profile</Link></li>
        </ul>
        
        <div className="logoutContainer">
          <button className="logoutBtn" onClick={handleLogout}>
            <img src="/picture/logout.png" alt="Logout" />
          </button>
        </div>
      </aside>

      {/* พื้นที่เนื้อหาหลักด้านขวา */}
      <div className="mainWrapper">
        
        {/* แถบเมนูด้านบน (Top Navbar) */}
        <header className="topNavbar">
          <div className="navIcons">
            {/* หมายเหตุ: ใน Next.js นิยมใช้ library อย่าง 'react-icons' มากกว่าการดึง CDN นอกมาตรงๆ แต่ถ้าคุณใส่ CDN FontAwesome ไว้ที่ไฟล์หลักแล้ว ก็ใช้แบบนี้ได้เลยครับ */}
            <i className="fa-solid fa-bell"></i>
            <i className="fa-solid fa-circle-user"></i>
          </div>
        </header>

        {/* พื้นที่สำหรับแสดงเนื้อหาของแต่ละหน้า (แทนที่สีเทา) */}
        <main className="contentArea">
          {children}
        </main>

      </div>
    </div>
  );
}
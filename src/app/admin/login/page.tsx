'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import { loginUser, logoutUser } from "@/services/auth";
import { auth, db } from "@/lib/firebase";
import { collection, query, where, getDocs } from "firebase/firestore";
import "@/components/styles/login.css";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      // 1. ล็อกอินเข้า Firebase
      await loginUser(email.trim(), password.trim());
      
      // 2. ตรวจสอบทันทีว่าอีเมลนี้อยู่ในคอลเลกชัน ADMIN หรือไม่
      const q = query(collection(db, "ADMIN"), where("Admin_email", "==", email.trim()));
      const adminSnap = await getDocs(q);

      if (adminSnap.empty) {
        // ถ้าไม่ใช่ Admin ให้ Logout ทันที
        await logoutUser();
        setError('บัญชีนี้ไม่มีสิทธิ์เข้าถึงระบบผู้ดูแลระบบ');
      } else {
        // เป็น Admin ให้ไปที่ Dashboard ของ Admin
        router.push('/admin/dashboard');
      }
    } catch (error: any) {
      console.error("Admin Login Error:", error);
      if (error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
        setError('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
      } else {
        setError('เกิดข้อผิดพลาดในการเข้าสู่ระบบ');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-wrapper">
      <div className="login-box">
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <i className="fa-solid fa-user-shield" style={{ fontSize: '48px', color: '#8b5cf6' }}></i>
        </div>
        <h1 className="login-head">Admin Portal</h1>

        {error && (
          <div className="error">{error}</div>
        )}

        <form className="login-form" onSubmit={handleAdminLogin}>
          <input 
            type="email"
            placeholder="ADMIN EMAIL"
            required
            className="login-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <input 
            type="password"
            placeholder="PASSWORD"
            required
            className="login-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <button 
            type="submit" 
            disabled={loading} 
            className="login-button" 
            style={{ backgroundColor: '#8b5cf6', marginTop: '16px' }}
          >
            {loading ? 'กำลังตรวจสอบสิทธิ์...' : 'เข้าสู่ระบบ Admin'}
          </button>
        </form>
        
        <div style={{ marginTop: '32px', textAlign: 'center', borderTop: '1px solid #eee', paddingTop: '20px' }}>
          <button 
            onClick={() => router.push('/login')}
            style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: '14px', fontWeight: '500' }}
          >
            <i className="fa-solid fa-arrow-left" style={{ marginRight: '8px' }}></i>
            กลับไปหน้าเจ้าของหอพัก (Owner Login)
          </button>
        </div>
      </div>
    </div>
  );
}

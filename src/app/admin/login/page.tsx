'use client';

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { loginUser, logoutUser } from "@/services/auth";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs } from "firebase/firestore";
import { useAuth } from "@/services/AuthContext";
import "@/components/styles/login.css";

export default function AdminLoginPage() {
  const router = useRouter();
  const { user, adminData, loading: authLoading } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // ถ้าล็อกอินอยู่แล้วในฐานะ Admin ให้เด้งไป Admin Dashboard ทันที
  useEffect(() => {
    if (authLoading) return;
    if (user && adminData) {
      router.replace('/admin/dashboard');
    }
  }, [user, adminData, authLoading, router]);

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
        setLoading(false);
      } else {
        // เข้าสู่ระบบสำเร็จ: นำทางไปยัง Admin Dashboard ทันที
        router.replace('/admin/dashboard');
      }
    } catch (err: unknown) {
      console.error("Admin Login Error:", err);
      if (err && typeof err === 'object' && 'code' in err && 
          (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential')) {
        setError('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
      } else {
        setError('เกิดข้อผิดพลาดในการเข้าสู่ระบบ');
      }
      setLoading(false);
    }
  };

  // แสดงหน้าโหลดหากตรวจพบว่ามี Admin Session อยู่แล้ว
  if (authLoading || (user && adminData)) {
    return (
      <div className="login-wrapper" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ textAlign: 'center', color: '#64748b' }}>
          <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: '32px', color: '#8b5cf6', marginBottom: '16px' }}></i>
          <p style={{ fontSize: '15px', fontWeight: '500' }}>กำลังโหลด...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="login-wrapper">
      <div className="login-box">
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          
        </div>
        <h1 className="login-head">เข้าสู่ระบบ</h1>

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
            {loading ? 'กำลังโหลด...' : 'เข้าสู่ระบบ Admin'}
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

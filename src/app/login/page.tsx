'use client';

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { loginUser, logoutUser } from "@/services/auth";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs } from "firebase/firestore";
import { useAuth } from "@/services/AuthContext";
import "@/components/styles/login.css";

export default function LoginPage() {
  const router = useRouter();
  const { user, ownerData, adminData, loading: authLoading } = useAuth();

  const [ email, setEmail ] = useState('');
  const [ password, setPassword ] = useState('');
  const [ error, setError ] = useState('');
  const [ loading, setLoading ] = useState(false);

  // ถ้าล็อกอินอยู่แล้ว ให้เด้งไป Dashboard ทันทีโดยไม่แสดงฟอร์มซ้ำ
  useEffect(() => {
    if (authLoading) return;
    if (user) {
      if (adminData) {
        router.replace('/admin/dashboard');
      } else if (ownerData) {
        router.replace('/dashboard');
      }
    }
  }, [user, ownerData, adminData, authLoading, router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      // 1. ล็อกอินเข้า Firebase
      await loginUser(email.trim(), password.trim());
      
      // 2. ตรวจสอบทันทีว่าอีเมลนี้อยู่ในคอลเลกชัน OWNER หรือไม่
      const q = query(collection(db, "OWNER"), where("Owner_email", "==", email.trim()));
      const ownerSnap = await getDocs(q);

      if (ownerSnap.empty) {
        // ถ้าไม่ใช่ Owner ให้ Logout ทันที
        await logoutUser();
        setError('บัญชีนี้ไม่มีสิทธิ์เข้าถึงระบบเจ้าของหอพัก');
        setLoading(false);
      } else {
        // เข้าสู่ระบบสำเร็จ: นำทางไปยัง Dashboard ทันที และค้าง loading ไว้เพื่อความสมูท
        router.replace('/dashboard');
      }
    } catch (error) {
      console.error("Login Error Catch:", error);
      if (error instanceof Error && 'code' in error) { 
        const firebaseError = error as { code: string };
        if ( firebaseError.code === 'auth/user-not-found' || 
             firebaseError.code === 'auth/wrong-password' || 
             firebaseError.code === 'auth/invalid-credential') {
          setError('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
        } else { 
          setError('เกิดข้อผิดพลาด กรุณาลองอีกครั้ง');
        }
      } else {
        setError('เกิดข้อผิดพลาด กรุณาลองอีกครั้ง');
      }
      setLoading(false);
    }
  };

  // แสดงหน้าโหลดหากตรวจพบว่ามี Session อยู่แล้ว เพื่อความเนียนตา
  if (authLoading || (user && (ownerData || adminData))) {
    return (
      <div className="login-wrapper" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ textAlign: 'center', color: '#64748b' }}>
          <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: '32px', color: '#3b82f6', marginBottom: '16px' }}></i>
          <p style={{ fontSize: '15px', fontWeight: '500' }}>กำลังโหลด...</p>
        </div>
      </div>
    );
  }


    return (
    <div className="login-wrapper">
      <div className="login-box">
        <h1 className="login-head">เข้าสู่ระบบ</h1>

        {error && (
          <div className="error">{error}</div>
        )}

        <form className="login-form" onSubmit={handleLogin}>
          <input 
            type="email"
            placeholder="EMAIL"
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

          <div className="forget-password">
            <Link href="/forget-password" >ลืมรหัสผ่าน?</Link>
          </div>

          <button type="submit"  disabled={loading} className="login-button">
            {loading ? 'กำลังโหลด...' : 'เข้าสู่ระบบ'}
          </button>
        </form>

        <div style={{ marginTop: '24px', textAlign: 'center', borderTop: '1px solid #eee', paddingTop: '16px' }}>
          <Link href="/admin/login" style={{ color: '#8b5cf6', fontSize: '14px', fontWeight: '600', textDecoration: 'none' }}>
            <i className="fa-solid fa-lock-open" style={{ marginRight: '6px' }}></i>
            เข้าสู่ระบบสำหรับผู้ดูแลระบบ (Admin)
          </Link>
        </div>
      </div>
    </div>
    );
}
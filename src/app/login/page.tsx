'use client';

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { loginUser, logoutUser, resolveUserRole } from "@/services/auth";
import { useAuth } from "@/services/AuthContext";
import LoadingSpinner from "@/components/LoadingSpinner";
import "@/components/styles/login.css";

export default function LoginPage() {
  const router = useRouter();
  const { user, ownerData, adminData, loading: authLoading, syncAuthSession } = useAuth();

  const [ email, setEmail ] = useState('');
  const [ password, setPassword ] = useState('');
  const [ error, setError ] = useState('');
  const [ loading, setLoading ] = useState(false);
  const hasNavigatedRef = useRef(false);

  // ถ้าล็อกอินอยู่แล้ว ให้เด้งไป Dashboard ตามสิทธิ์ทันทีโดยไม่แสดงฟอร์มซ้ำ
  useEffect(() => {
    if (authLoading || loading || hasNavigatedRef.current) return;
    if (user) {
      if (adminData) {
        hasNavigatedRef.current = true;
        router.replace('/admin/dashboard');
      } else if (ownerData) {
        hasNavigatedRef.current = true;
        router.replace('/dashboard');
      }
    }
  }, [user, ownerData, adminData, authLoading, loading, router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const trimmedEmail = email.trim();
    const trimmedPassword = password.trim();

    try {
      // 1. ยืนยันตัวตน (Authentication) ผ่าน Firebase
      const firebaseUser = await loginUser(trimmedEmail, trimmedPassword);

      // 2. ตรวจสอบสิทธิ์ (Authorization) ว่าบัญชีนี้อยู่ในกลุ่ม Admin หรือ Owner
      const resolved = await resolveUserRole(trimmedEmail, firebaseUser.uid);

      if (resolved.role === 'admin') {
        hasNavigatedRef.current = true;
        syncAuthSession(firebaseUser, resolved);
        router.replace('/admin/dashboard');
      } else if (resolved.role === 'owner') {
        hasNavigatedRef.current = true;
        syncAuthSession(firebaseUser, resolved);
        router.replace('/dashboard');
      } else {
        // ถ้าไม่มีสิทธิ์ทั้ง Admin และ Owner ให้ Logout ทันที
        await logoutUser();
        setError('บัญชีนี้ไม่มีสิทธิ์เข้าถึงระบบ (สำหรับเจ้าของหอพักหรือผู้ดูแลระบบเท่านั้น)');
        setLoading(false);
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

  // แสดงหน้าโหลดระหว่างตรวจสอบ session เริ่มต้นหรือเมื่อมีสิทธิ์พร้อม redirect
  if ((authLoading && !loading) || (user && (ownerData || adminData))) {
    return (
      <div className="login-wrapper" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', color: '#64748b', fontSize: '15px', fontWeight: '500' }}>
        <LoadingSpinner label="กำลังโหลด..." />
      </div>
    );
  }


    return (
    <div className="login-wrapper">
      <div className="login-box">
        <h1 className="login-head" style={{ marginBottom: '8px' }}>เข้าสู่ระบบ</h1>
        <p style={{ textAlign: 'center', color: '#64748b', fontSize: '14px', marginBottom: '28px' }}>
          สำหรับเจ้าของหอพัก และผู้ดูแลระบบ
        </p>

        {error && (
          <div className="error">{error}</div>
        )}

        <form className="login-form" onSubmit={handleLogin}>
          <input 
            type="email"
            placeholder="อีเมล"
            required
            className="login-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <input 
            type="password"
            placeholder="รหัสผ่าน"
            required
            className="login-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <div className="forget-password">
            <Link href="/forget-password" >ลืมรหัสผ่าน?</Link>
          </div>

          <button type="submit" disabled={loading} className="login-button" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            {loading ? <LoadingSpinner size="sm" light label="กำลังโหลด..." /> : 'เข้าสู่ระบบ'}
          </button>
        </form>
      </div>
    </div>
    );
}
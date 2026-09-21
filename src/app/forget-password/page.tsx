'use client';

import { useState } from "react";
import Link from "next/link";
import { resetpasswordUser } from "@/services/auth";
import "@/components/styles/login.css"; // Reuse login styles for consistency

export default function ForgetPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setError('');
    setLoading(true);

    try {
      await resetpasswordUser(email.trim());
      setMessage('ระบบได้ส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ไปยังอีเมลของคุณแล้ว กรุณาตรวจสอบในกล่องจดหมาย (หรือ Junk mail)');
      setEmail('');
    } catch (err: unknown) {
      console.error("Reset Password Error:", err);
      if (err && typeof err === 'object' && 'code' in err) {
        if (err.code === 'auth/user-not-found') {
          setError('ไม่พบอีเมลนี้ในระบบ');
        } else if (err.code === 'auth/invalid-email') {
          setError('รูปแบบอีเมลไม่ถูกต้อง');
        } else {
          setError('เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง');
        }
      } else {
        setError('เกิดข้อผิดพลาดที่ไม่รู้จัก');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-wrapper">
      <div className="login-box">
        <h1 className="login-head">Forgot Password</h1>
        <p style={{ textAlign: 'center', color: '#64748b', marginBottom: '24px', fontSize: '14px' }}>
          กรอกอีเมลของคุณเพื่อรับลิงก์สำหรับตั้งรหัสผ่านใหม่
        </p>

        {message && (
          <div style={{ backgroundColor: '#f0fdf4', color: '#166534', padding: '12px', borderRadius: '8px', marginBottom: '16px', fontSize: '14px', border: '1px solid #bbf7d0' }}>
            {message}
          </div>
        )}

        {error && (
          <div className="error">{error}</div>
        )}

        <form className="login-form" onSubmit={handleResetPassword}>
          <input 
            type="email"
            placeholder="EMAIL"
            required
            className="login-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
  
          <button type="submit" disabled={loading} className="login-button">
            {loading ? 'กำลังส่งข้อมูล...' : 'ส่งลิงก์ตั้งรหัสผ่านใหม่'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: '24px' }}>
          <Link href="/login" style={{ color: '#3b82f6', fontWeight: '600', fontSize: '14px', textDecoration: 'none' }}>
            <i className="fa-solid fa-arrow-left" style={{ marginRight: '8px' }}></i>
            กลับไปยังหน้าเข้าสู่ระบบ
          </Link>
        </div>
      </div>
    </div>
  );
}

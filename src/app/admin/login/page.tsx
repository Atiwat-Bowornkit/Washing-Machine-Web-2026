'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { loginUser } from "@/services/auth";
import "@/components/styles/login.css";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
  
    try {
      await loginUser(email.trim(), password.trim());
      // AuthContext will handle redirection to /admin/dashboard
    } catch (error: any) {
      console.error("Admin Login Error:", error);
      setError('อีเมลหรือรหัสผ่านไม่ถูกต้อง หรือคุณไม่มีสิทธิ์เข้าถึงส่วนนี้');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-wrapper" style={{ backgroundColor: '#1e293b' }}>
      <div className="login-box" style={{ borderTop: '5px solid #8b5cf6' }}>
        <div style={{ textAlign: 'center', marginBottom: '20px' }}>
            <i className="fa-solid fa-user-shield" style={{ fontSize: '48px', color: '#8b5cf6' }}></i>
        </div>
        <h1 className="login-head" style={{ color: '#1e293b' }}>Admin Access</h1>
        <p style={{ textAlign: 'center', color: '#64748b', marginBottom: '24px', fontSize: '14px' }}>
          ส่วนของผู้ดูแลระบบกรุณาเข้าสู่ระบบ
        </p>

        {error && (
          <div className="error" style={{ backgroundColor: '#fef2f2', color: '#dc2626', border: '1px solid #fee2e2' }}>
            {error}
          </div>
        )}

        <form className="login-form" onSubmit={handleLogin}>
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
            style={{ backgroundColor: '#8b5cf6', boxShadow: '0 4px 6px -1px rgba(139, 92, 246, 0.3)' }}
          >
            {loading ? 'กำลังเข้าสู่ระบบ...' : 'Login as Admin'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: '24px' }}>
          <Link href="/login" style={{ color: '#64748b', fontSize: '13px', textDecoration: 'none' }}>
            ไม่ใช่ Admin? กลับไปยังหน้า Owner Login
          </Link>
        </div>
      </div>
    </div>
  );
}

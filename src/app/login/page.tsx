'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { loginUser } from "@/services/auth";
import "@/components/styles/login.css";

export default function LoginPage() {

  const router = useRouter();
  const [ email, setEmail ] = useState('');
  const [ password, setPassword ] = useState('');
  const [ error, setError ] = useState('');
  const [ loading, setLoading ] = useState(false);

  const handleLogin = async (e: { preventDefault: () => void; }) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await loginUser(email.trim(), password.trim());
      // AuthContext will handle redirection based on role
    } catch (error) {
      console.error("Login Error Catch:", error);
      if (error instanceof Error && 'code' in error) { 
        const firebaseError = error as { code: string };
        console.log("Firebase Error Code:", firebaseError.code);

        if ( firebaseError.code === 'auth/user-not-found' || 
             firebaseError.code === 'auth/wrong-password' || 
             firebaseError.code === 'auth/invalid-credential') {
          setError('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
        } else { 
          setError('เกิดข้อผิดพลาด กรุณาลองอีกครั้ง');
        }
      }
    } finally {
      setLoading(false);
    }
  };


  return (
    <div className="login-wrapper">
      <div className="login-box">
        <h1 className="login-head">Sign in</h1>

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
            {loading ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
          </button>
        </form>
      </div>
    </div>
  );
}
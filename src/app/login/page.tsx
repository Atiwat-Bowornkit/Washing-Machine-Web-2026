'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { loginUser, loginWithGoogle } from "@/services/auth";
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
      // ลบช่องว่างหัวท้ายออกก่อนส่งให้ Firebase
      await loginUser(email.trim(), password.trim());
      router.push('/dashboard');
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

  const handleGoogleLogin = async () => {
    try {
      await loginWithGoogle();
      router.push('/dashboard');
    } catch (error) {
      console.log("xxx",error)
      alert('ไม่สามารถเข้าสู่ระบบด้วย Google ได้ กรุณาลองใหม่');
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
  
        <div className="register-link">
          ไม่มีบัญชี? <a href="/register">สมัครสมาชิกใหม่</a>
        </div>
  
        <div className="divider">
          <hr/>
          <span>or</span>
          <hr/>
        </div>
  
        <button type="button" className="google-button" onClick={handleGoogleLogin}>
          <svg width="24" height="24" viewBox="-3 0 262 262" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid"><path d="M255.878 133.451c0-10.734-.871-18.567-2.756-26.69H130.55v48.448h71.947c-1.45 12.04-9.283 30.172-26.69 42.356l-.244 1.622 38.755 30.023 2.685.268c24.659-22.774 38.875-56.282 38.875-96.027" fill="#4285F4"/><path d="M130.55 261.1c35.248 0 64.839-11.605 86.453-31.622l-41.196-31.913c-11.024 7.688-25.82 13.055-45.257 13.055-34.523 0-63.824-22.773-74.269-54.25l-1.531.13-40.298 31.187-.527 1.465C35.393 231.798 79.49 261.1 130.55 261.1" fill="#34A853"/><path d="M56.281 156.37c-2.756-8.123-4.351-16.827-4.351-25.82 0-8.994 1.595-17.697 4.206-25.82l-.073-1.73L15.26 71.312l-1.335.635C5.077 89.644 0 109.517 0 130.55s5.077 40.905 13.925 58.602l42.356-32.782" fill="#FBBC05"/><path d="M130.55 50.479c24.514 0 41.05 10.589 50.479 19.438l36.844-35.974C195.245 12.91 165.798 0 130.55 0 79.49 0 35.393 29.301 13.925 71.947l42.211 32.783c10.59-31.477 39.891-54.251 74.414-54.251" fill="#EB4335"/></svg>
          Continue with Google
        </button>
      </div>
    </div>
  );
}
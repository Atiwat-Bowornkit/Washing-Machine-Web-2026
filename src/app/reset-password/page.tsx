'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { resetpasswordUser } from '@/services/auth';
import Link from 'next/link';
import '@/components/styles/reset-password.css';

export default function ResetPasswordPage() {
    const router = useRouter();
    const [ email, setEmail ] = useState('');
    const [ error, setError ] = useState('');
    const [ messge, setmessge ] = useState('');
    const [ loading, setLoading ] = useState(false);

    const handleresetpassword = async (e: { preventDefault: () => void}) => {
        e.preventDefault();
        setError('');
        setmessge('');
        setLoading(true);

        try {
            await resetpasswordUser(email);
            setmessge('ส่งลิงก์สำหรับรีเซ็ตรหัสผ่านไปยังอีเมลของคุณแล้ว');
            console.log(email);
        } catch (error) {
            if ( error instanceof Error && 'code' in error) {
                const firebaseError = error as { code:string};

                if (firebaseError.code === 'auth/user-not-found') {
                    setError('ไม่พบอีเมลนี้')
                } else if (firebaseError.code === 'auth/invalid-email') {
                    setError('รูปแบบอีเมลไม่ถูกต้อง')
                } else {
                    setError('เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง')
                }
            }

        } finally {
            setLoading(false)
        }
    }
 
    return (
        <div className="reset-password-wrapper">
            <div className="reset-password-box">
                <h1 className="reset-password-head">Reset Password</h1>
                <h2 className="reset-password-subtitle">กรอกอีเมลเพื่อรีเช็ตรหัสผ่าน</h2>

                {error && (
                    <div className='error'>{error}</div>
                )}
                {error && (
                    <div className='success'>{messge}</div>
                )}

                <form className="reset-password-form" onSubmit={handleresetpassword} >
                <input
                    type="email"
                    placeholder="EMAIL"
                    className="reset-password-input"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                />

                <button className="reset-password-submit" disabled={loading} >
                    {loading? "กำลังส่ง...": "รีเช็ตรหัสผ่าน"}</button>
                </form>

                <div className="reset-password-link">
                    ← <Link href="/login">กลับไปหน้าเข้าสู่ระบบ</Link>
                </div>
            </div>
        </div>
    )
}
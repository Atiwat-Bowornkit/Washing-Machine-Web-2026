'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { adminCreateAccount } from '@/services/auth';
import { db } from '@/lib/firebase';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '@/services/AuthContext';
import '@/components/styles/register.css';

export default function AdminRegisterAdminPage() {
  const router = useRouter();
  const { isAdmin, loading: authLoading } = useAuth();

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    password: '',
    confirmPassword: '',
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    // Client-side validations
    if (formData.password !== formData.confirmPassword) {
      setError('รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน กรุณาตรวจสอบอีกครั้ง');
      return;
    }

    if (formData.password.length < 6) {
      setError('รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร');
      return;
    }

    setLoading(true);

    try {
      // 1. สร้างบัญชีผ่าน secondaryAuth เพื่อไม่ให้กระทบ Session ของ Admin ที่กำลังล็อกอินอยู่
      const user = await adminCreateAccount(
        formData.email.trim(),
        formData.password.trim(),
        formData.name.trim()
      );

      // 2. บันทึกข้อมูล Admin ลง Firestore คอลเลกชัน ADMIN
      await setDoc(doc(db, 'ADMIN', user.uid), {
        Admin_ID: user.uid,
        Admin_name: formData.name.trim(),
        Admin_email: formData.email.trim(),
        Admin_tel: formData.phone.trim(),
        Admin_address: formData.address.trim(),
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });

      setSuccess(`ลงทะเบียนผู้ดูแลระบบ "${formData.name}" (อีเมล: ${formData.email}) สำเร็จเรียบร้อยแล้ว`);
      setFormData({
        name: '',
        email: '',
        phone: '',
        address: '',
        password: '',
        confirmPassword: '',
      });
    } catch (err: unknown) {
      console.error('Admin Register Admin Error:', err);

      if (err && typeof err === 'object' && 'code' in err) {
        const firebaseErr = err as { code: string };
        if (firebaseErr.code === 'auth/email-already-in-use') {
          setError('อีเมลนี้ถูกใช้งานไปแล้วในระบบ กรุณาใช้อีเมลอื่น หรือตรวจสอบในระบบว่าอีเมลนี้เคยลงทะเบียนไว้แล้วหรือไม่');
        } else if (firebaseErr.code === 'auth/invalid-email') {
          setError('รูปแบบอีเมลไม่ถูกต้อง');
        } else if (firebaseErr.code === 'auth/weak-password') {
          setError('รหัสผ่านคาดเดาง่ายเกินไป ต้องมีอย่างน้อย 6 ตัวอักษร');
        } else {
          setError('เกิดข้อผิดพลาดในการสร้างบัญชี: ' + ((err as { message?: string }).message || 'ไม่สามารถดำเนินการได้'));
        }
      } else {
        setError('เกิดข้อผิดพลาดที่ไม่สามารถระบุได้ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setLoading(false);
    }
  };

  if (authLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <p style={{ color: '#64748b', fontWeight: '500' }}>กำลังตรวจสอบสิทธิ์...</p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="register-container">
        <div className="register-card" style={{ textAlign: 'center' }}>
          <i className="fa-solid fa-triangle-exclamation" style={{ fontSize: '48px', color: '#f59e0b', marginBottom: '16px' }}></i>
          <h2 style={{ fontSize: '20px', fontWeight: '700', color: '#1e293b', marginBottom: '8px' }}>
            เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น
          </h2>
          <p style={{ color: '#64748b', marginBottom: '24px' }}>
            หน้านี้สงวนไว้สำหรับผู้ดูแลระบบในการลงทะเบียนเปิดบัญชี Admin ใหม่
          </p>
          <Link href="/admin/login" className="btn-primary" style={{ textDecoration: 'none', backgroundColor: '#8b5cf6' }}>
            เข้าสู่ระบบ Admin
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="register-container">
      <div className="register-card">
        <div className="register-header">
          <h1 className="register-title">
            <i className="fa-solid fa-user-shield" style={{ color: '#8b5cf6' }}></i>
            ลงทะเบียนผู้ดูแลระบบใหม่ (Admin)
          </h1>
          <p className="register-subtitle">
            ผู้ดูแลระบบสามารถสร้างบัญชีผู้ดูแลระบบเพิ่มเติม เพื่อร่วมบริหารจัดการระบบได้ที่นี่
          </p>
        </div>

        {error && (
          <div className="register-alert-error">
            <i className="fa-solid fa-circle-exclamation"></i>
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="register-alert-success">
            <i className="fa-solid fa-circle-check" style={{ fontSize: '20px' }}></i>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: '600', marginBottom: '4px' }}>สำเร็จ!</div>
              <div>{success}</div>
              <div style={{ marginTop: '12px', display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => router.push('/admin/admins')}
                  style={{
                    backgroundColor: '#16a34a',
                    color: 'white',
                    border: 'none',
                    padding: '6px 14px',
                    borderRadius: '6px',
                    fontSize: '13px',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  ไปยังหน้ารายการ Admin
                </button>
                <button
                  type="button"
                  onClick={() => setSuccess('')}
                  style={{
                    backgroundColor: '#ffffff',
                    color: '#16a34a',
                    border: '1px solid #16a34a',
                    padding: '6px 14px',
                    borderRadius: '6px',
                    fontSize: '13px',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  ลงทะเบียนเพิ่มอีก
                </button>
              </div>
            </div>
          </div>
        )}

        <form className="register-form" onSubmit={handleRegister}>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">
                ชื่อ-นามสกุล <span className="required">*</span>
              </label>
              <input
                type="text"
                name="name"
                placeholder="เช่น ผู้ดูแลระบบ สมเกียรติ"
                required
                className="form-input"
                value={formData.name}
                onChange={handleChange}
              />
            </div>

            <div className="form-group">
              <label className="form-label">
                อีเมล Admin (สำหรับเข้าสู่ระบบ) <span className="required">*</span>
              </label>
              <input
                type="email"
                name="email"
                placeholder="เช่น admin.new@example.com"
                required
                className="form-input"
                value={formData.email}
                onChange={handleChange}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">เบอร์โทรศัพท์ติดต่อ</label>
              <input
                type="tel"
                name="phone"
                placeholder="เช่น 0891234567"
                className="form-input"
                value={formData.phone}
                onChange={handleChange}
              />
            </div>

            <div className="form-group">
              <label className="form-label">ที่อยู่ / ฝ่ายงานที่รับผิดชอบ</label>
              <input
                type="text"
                name="address"
                placeholder="เช่น สำนักงานบริหารจัดการ อาคาร 1"
                className="form-input"
                value={formData.address}
                onChange={handleChange}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">
                รหัสผ่านเริ่มต้น <span className="required">* (อย่างน้อย 6 ตัวอักษร)</span>
              </label>
              <input
                type="password"
                name="password"
                placeholder="กำหนดรหัสผ่าน"
                required
                className="form-input"
                value={formData.password}
                onChange={handleChange}
              />
            </div>

            <div className="form-group">
              <label className="form-label">
                ยืนยันรหัสผ่าน <span className="required">*</span>
              </label>
              <input
                type="password"
                name="confirmPassword"
                placeholder="กรอกรหัสผ่านอีกครั้ง"
                required
                className="form-input"
                value={formData.confirmPassword}
                onChange={handleChange}
              />
            </div>
          </div>

          <div className="register-actions">
            <Link href="/admin/admins" className="btn-secondary">
              <i className="fa-solid fa-arrow-left" style={{ marginRight: '8px' }}></i>
              ย้อนกลับ
            </Link>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary admin-btn"
            >
              {loading ? (
                <>
                  <i className="fa-solid fa-spinner fa-spin"></i>
                  <span>กำลังสร้างบัญชี...</span>
                </>
              ) : (
                <>
                  <i className="fa-solid fa-user-shield"></i>
                  <span>ลงทะเบียน Admin</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

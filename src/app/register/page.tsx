'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/services/AuthContext';
import Link from 'next/link';

export default function RegisterRedirectPage() {
  const router = useRouter();
  const { user, isAdmin, loading } = useAuth();

  useEffect(() => {
    if (loading) return;

    if (isAdmin) {
      router.replace('/admin/register');
    } else if (user) {
      router.replace('/dashboard');
    } else {
      router.replace('/admin/login');
    }
  }, [user, isAdmin, loading, router]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '80vh', padding: '20px', textAlign: 'center' }}>
      <p style={{ color: '#64748b', fontSize: '16px', marginBottom: '16px' }}>กำลังนำท่านไปยังหน้าลงทะเบียน...</p>
      <Link href="/admin/login" style={{ color: '#3b82f6', textDecoration: 'none', fontWeight: '600' }}>
        หากหน้าจอไม่เปลี่ยนอัตโนมัติ คลิกที่นี่เพื่อเข้าสู่ระบบ Admin
      </Link>
    </div>
  );
}

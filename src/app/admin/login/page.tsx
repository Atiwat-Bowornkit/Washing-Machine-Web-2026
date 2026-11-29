'use client';

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/services/AuthContext";
import LoadingSpinner from "@/components/LoadingSpinner";
import "@/components/styles/login.css";

export default function AdminLoginPage() {
  const router = useRouter();
  const { user, adminData, ownerData, loading: authLoading } = useAuth();

  useEffect(() => {
    if (authLoading) return;
    if (user && adminData) {
      router.replace('/admin/dashboard');
    } else if (user && ownerData) {
      router.replace('/dashboard');
    } else {
      router.replace('/login');
    }
  }, [user, adminData, ownerData, authLoading, router]);

  return (
    <div className="login-wrapper" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', color: '#64748b', fontSize: '15px', fontWeight: '500' }}>
      <LoadingSpinner label="กำลังนำไปยังหน้าเข้าสู่ระบบ..." />
    </div>
  );
}

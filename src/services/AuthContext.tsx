'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { useRouter, usePathname } from 'next/navigation';
import { OwnerData, AdminData } from '@/types/database';
import { clearAuthCookies, logoutUser, resolveUserRole, ResolvedUserRole, setAuthCookies } from '@/services/auth';

interface AuthContextType {
  user: User | null;
  ownerData: OwnerData | null;
  adminData: AdminData | null;
  loading: boolean;
  isAdmin: boolean;
  isOwner: boolean;
  isLoggingOut: boolean;
  logout: () => Promise<void>;
  syncAuthSession: (firebaseUser: User, resolved: ResolvedUserRole) => void;
}

const AuthContext = createContext<AuthContextType>({ 
  user: null, 
  ownerData: null, 
  adminData: null,
  loading: true,
  isAdmin: false,
  isOwner: false,
  isLoggingOut: false,
  logout: async () => {},
  syncAuthSession: () => {},
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [ownerData, setOwnerData] = useState<OwnerData | null>(null);
  const [adminData, setAdminData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const syncedUidRef = useRef<string | null>(null);
  const router = useRouter();
  const pathname = usePathname();

  const syncAuthSession = useCallback((firebaseUser: User, resolved: ResolvedUserRole) => {
    syncedUidRef.current = firebaseUser.uid;
    setUser(firebaseUser);
    if (resolved.role === 'admin') {
      setAdminData(resolved.adminData);
      setOwnerData(null);
      setAuthCookies('admin');
    } else if (resolved.role === 'owner') {
      setOwnerData(resolved.ownerData);
      setAdminData(null);
      setAuthCookies('owner');
    } else {
      setOwnerData(null);
      setAdminData(null);
      clearAuthCookies();
    }
    setLoading(false);
  }, []);

  const logout = async () => {
    const confirmLogout = window.confirm("คุณต้องการออกจากระบบใช่หรือไม่?");
    if (!confirmLogout) return;

    try {
      // 1. เข้าสู่สถานะโหลดทันที (แสดงหน้าจอโหลด "กำลังโหลด..." หน้าเดียวกับตอนเข้าสู่ระบบ)
      setIsLoggingOut(true);
      syncedUidRef.current = null;

      // 2. เคลียร์ Cookies ทันที
      clearAuthCookies();

      // 3. เรียก Logout ใน Firebase
      await logoutUser();

      // 4. นำทางไปยังหน้า Login ทันทีแบบ SPA ไม่กระพริบ
      router.replace('/login');
    } catch (error) {
      setIsLoggingOut(false);
      console.error("Logout Error:", error);
      alert("เกิดข้อผิดพลาดในการออกจากระบบ: " + (error instanceof Error ? error.message : "ไม่ทราบสาเหตุ"));
    }
  };

  useEffect(() => {
    const publicPaths = ['/login', '/forget-password'];
    if (publicPaths.includes(pathname) && isLoggingOut) {
      setIsLoggingOut(false);
    }
  }, [pathname, isLoggingOut]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        if (syncedUidRef.current === firebaseUser.uid) {
          return;
        }
        setLoading(true);
        setUser(firebaseUser);
        const userEmail = firebaseUser.email?.trim() || '';

        try {
          const resolved = await resolveUserRole(userEmail, firebaseUser.uid);
          if (resolved.role === 'admin') {
            setAdminData(resolved.adminData);
            setOwnerData(null);
            setAuthCookies('admin');
          } else if (resolved.role === 'owner') {
            setOwnerData(resolved.ownerData);
            setAdminData(null);
            setAuthCookies('owner');
          } else {
            setOwnerData(null);
            setAdminData(null);
            clearAuthCookies();
          }
        } catch (error) {
          console.error("Error fetching user role data:", error);
          setOwnerData(null);
          setAdminData(null);
          clearAuthCookies();
        }
      } else {
        syncedUidRef.current = null;
        setUser(null);
        setOwnerData(null);
        setAdminData(null);
        clearAuthCookies();
        console.log("Auth session cleared");
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (loading || isLoggingOut) return;

    const publicPaths = ['/login', '/forget-password'];
    const isPublicPage = publicPaths.includes(pathname);
    const isAdminPath = pathname.startsWith('/admin');

    if (!user) {
      if (!isPublicPage) {
        router.replace('/login');
      }
    } else {
      if (isPublicPage) {
        if (syncedUidRef.current === user.uid) {
          return;
        }
        if (adminData) {
          router.replace('/admin/dashboard');
        } else if (ownerData) {
          router.replace('/dashboard');
        }
      } else if (!adminData && !ownerData) {
        router.replace('/login');
      } else if (isAdminPath && !adminData) {
        router.replace('/dashboard');
      } else if (!isAdminPath && adminData && pathname !== '/profile') {
        router.replace('/admin/dashboard');
      }
    }
  }, [user, loading, isLoggingOut, pathname, router, adminData, ownerData]);

  const isAdmin = !!adminData;
  const isOwner = !!ownerData;

  return (
    <AuthContext.Provider value={{ user, ownerData, adminData, loading, isAdmin, isOwner, isLoggingOut, logout, syncAuthSession }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

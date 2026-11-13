'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, db } from '@/lib/firebase';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { useRouter, usePathname } from 'next/navigation';
import { OwnerData, AdminData } from '@/types/database';

interface AuthContextType {
  user: User | null;
  ownerData: OwnerData | null;
  adminData: AdminData | null;
  loading: boolean;
  isAdmin: boolean;
  isOwner: boolean;
  isLoggingOut: boolean;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({ 
  user: null, 
  ownerData: null, 
  adminData: null,
  loading: true,
  isAdmin: false,
  isOwner: false,
  isLoggingOut: false,
  logout: async () => {}
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [ownerData, setOwnerData] = useState<OwnerData | null>(null);
  const [adminData, setAdminData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  const logout = async () => {
    const confirmLogout = window.confirm("คุณต้องการออกจากระบบใช่หรือไม่?");
    if (!confirmLogout) return;

    try {
      // 1. เข้าสู่สถานะโหลดทันที (แสดงหน้าจอโหลด "กำลังโหลด..." หน้าเดียวกับตอนเข้าสู่ระบบ)
      setIsLoggingOut(true);

      const targetLogin = adminData ? '/admin/login' : '/login';

      // 2. เคลียร์ Cookies ทันที
      document.cookie = "isLoggedIn=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;";
      document.cookie = "userRole=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;";

      // 3. เรียก Logout ใน Firebase
      const { logoutUser } = await import('@/services/auth');
      await logoutUser();

      // 4. นำทางไปยังหน้า Login ทันทีแบบ SPA ไม่กระพริบ
      router.replace(targetLogin);
    } catch (error) {
      setIsLoggingOut(false);
      console.error("Logout Error:", error);
      alert("เกิดข้อผิดพลาดในการออกจากระบบ: " + (error instanceof Error ? error.message : "ไม่ทราบสาเหตุ"));
    }
  };

  useEffect(() => {
    const publicPaths = ['/login', '/forget-password', '/admin/login'];
    if (publicPaths.includes(pathname) && isLoggingOut) {
      setIsLoggingOut(false);
    }
  }, [pathname, isLoggingOut]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setLoading(true);
      if (firebaseUser) {
        setUser(firebaseUser);
        const userEmail = firebaseUser.email?.trim();
        
        // Set a simple cookie for middleware to know the user is authenticated
        document.cookie = `isLoggedIn=true; path=/; max-age=${60 * 60 * 24 * 7}`; // 1 week

        try {
          // 1. Check if Owner
          const qOwner = query(collection(db, "OWNER"), where("Owner_email", "==", userEmail));
          const ownerSnap = await getDocs(qOwner);
          
          if (!ownerSnap.empty) {
            const docSnap = ownerSnap.docs[0];
            const data = { id: docSnap.id, ...docSnap.data() } as OwnerData;
            setOwnerData(data);
            setAdminData(null);
            document.cookie = `userRole=owner; path=/; max-age=${60 * 60 * 24 * 7}`;
          } else {
            setOwnerData(null);
            // 2. Check if Admin
            const qAdmin = query(collection(db, "ADMIN"), where("Admin_email", "==", userEmail));
            const adminSnap = await getDocs(qAdmin);
            if (!adminSnap.empty) {
              const docSnap = adminSnap.docs[0];
              const data = { id: docSnap.id, ...docSnap.data() } as AdminData;
              setAdminData(data);
              document.cookie = `userRole=admin; path=/; max-age=${60 * 60 * 24 * 7}`;
            } else {
              setAdminData(null);
              document.cookie = `userRole=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;`;
            }
          }
        } catch (error) {
          console.error("Error fetching user role data:", error);
        }
      } else {
        setUser(null);
        setOwnerData(null);
        setAdminData(null);
        // Clear all session cookies
        document.cookie = "isLoggedIn=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;";
        document.cookie = "userRole=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;";
        console.log("Auth session cleared");
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (loading || isLoggingOut) return;

    const publicPaths = ['/login', '/forget-password', '/admin/login'];
    const isPublicPage = publicPaths.includes(pathname);
    const isAdminPath = pathname.startsWith('/admin');

    if (!user) {
      if (!isPublicPage) {
        router.replace(isAdminPath ? '/admin/login' : '/login');
      }
    } else {
      if (isPublicPage) {
        if (adminData) {
          router.replace('/admin/dashboard');
        } else if (ownerData) {
          router.replace('/dashboard');
        }
      } else if (isAdminPath && !adminData) {
        router.replace('/dashboard');
      } else if (!isAdminPath && adminData && pathname !== '/profile' && pathname !== '/admin/login') {
        router.replace('/admin/dashboard');
      }
    }
  }, [user, loading, isLoggingOut, pathname, router, adminData, ownerData]);

  const isAdmin = !!adminData;
  const isOwner = !!ownerData;

  return (
    <AuthContext.Provider value={{ user, ownerData, adminData, loading, isAdmin, isOwner, isLoggingOut, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

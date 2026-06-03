'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { useRouter, usePathname } from 'next/navigation';

interface AuthContextType {
  user: User | null;
  ownerData: any | null;
  adminData: any | null;
  loading: boolean;
  isAdmin: boolean;
  isOwner: boolean;
}

const AuthContext = createContext<AuthContextType>({ 
  user: null, 
  ownerData: null, 
  adminData: null,
  loading: true,
  isAdmin: false,
  isOwner: false
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [ownerData, setOwnerData] = useState<any | null>(null);
  const [adminData, setAdminData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setLoading(true);
      if (firebaseUser) {
        setUser(firebaseUser);
        const userEmail = firebaseUser.email?.trim();
        
        try {
          const { db } = await import('@/lib/firebase');
          const { collection, query, where, getDocs } = await import('firebase/firestore');
          
          // 1. Check if Owner
          const qOwner = query(collection(db, "OWNER"), where("Owner_email", "==", userEmail));
          const ownerSnap = await getDocs(qOwner);
          
          if (!ownerSnap.empty) {
            const doc = ownerSnap.docs[0];
            setOwnerData({ id: doc.id, ...doc.data() });
            setAdminData(null);
          } else {
            setOwnerData(null);
            // 2. Check if Admin
            const qAdmin = query(collection(db, "ADMIN"), where("Admin_email", "==", userEmail));
            const adminSnap = await getDocs(qAdmin);
            if (!adminSnap.empty) {
              const doc = adminSnap.docs[0];
              setAdminData({ id: doc.id, ...doc.data() });
            } else {
              setAdminData(null);
            }
          }
        } catch (error) {
          console.error("Error fetching user role data:", error);
        }
      } else {
        setUser(null);
        setOwnerData(null);
        setAdminData(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (loading) return;

    const publicPaths = ['/login', '/forget-password', '/admin/login'];
    const isPublicPage = publicPaths.includes(pathname);
    const isAdminPath = pathname.startsWith('/admin');

    if (!user) {
      if (!isPublicPage) {
        router.push('/login');
      }
    } else {
      // Logic for logged in users
      if (isPublicPage) {
        if (adminData) {
          router.push('/admin/dashboard');
        } else {
          router.push('/dashboard');
        }
      } else if (isAdminPath && !adminData) {
        // Owner trying to access admin pages
        router.push('/dashboard');
      } else if (!isAdminPath && adminData && pathname !== '/profile') {
        // Admin trying to access owner pages
        router.push('/admin/dashboard');
      }
    }
  }, [user, loading, pathname, router, adminData, ownerData]);

  const isAdmin = !!adminData;
  const isOwner = !!ownerData;

  return (
    <AuthContext.Provider value={{ user, ownerData, adminData, loading, isAdmin, isOwner }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

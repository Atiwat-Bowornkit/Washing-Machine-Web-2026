'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from '../../lib/firebase';
import { useRouter, usePathname } from 'next/navigation';

interface AuthContextType {
  user: User | null;
  ownerData: any | null;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType>({ user: null, ownerData: null, loading: true });

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [ownerData, setOwnerData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setUser(firebaseUser);
        
        try {
          const { db } = await import('../../lib/firebase');
          const { collection, query, where, getDocs } = await import('firebase/firestore');
          
          const q = query(collection(db, "OWNER"), where("Owner_email", "==", firebaseUser.email));
          const querySnapshot = await getDocs(q);
          
          if (!querySnapshot.empty) {
            const doc = querySnapshot.docs[0];
            console.log("Found Owner Document:", doc.id, doc.data());
            setOwnerData({ id: doc.id, ...doc.data() });
          } else {
            console.error(`No owner found for this email: ${firebaseUser.email}`);
            setOwnerData(null);
          }
        } catch (error) {
          console.error("Error fetching owner data:", error);
          setOwnerData(null);
        }
      } else {
        setUser(null);
        setOwnerData(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (loading) return;

    if (!user && pathname !== '/login') {
      router.push('/login');
    } else if (user && ownerData && pathname === '/login') {
      router.push('/dashboard');
    }
  }, [user, ownerData, loading, pathname, router]);

  return (
    <AuthContext.Provider value={{ user, ownerData, loading }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

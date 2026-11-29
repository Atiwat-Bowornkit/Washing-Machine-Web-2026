import { auth, db, secondaryAuth } from '@/lib/firebase';
import {
    createUserWithEmailAndPassword, 
    signInWithEmailAndPassword, 
    signOut, 
    sendPasswordResetEmail,
    GoogleAuthProvider, 
    signInWithPopup,
    updatePassword,
    EmailAuthProvider,
    reauthenticateWithCredential,
    browserSessionPersistence,
    setPersistence,
    User,
    UserCredential,
    updateProfile} from 'firebase/auth';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { AdminData, OwnerData } from '@/types/database';

export type ResolvedUserRole =
    | { role: 'admin'; adminData: AdminData; ownerData: null }
    | { role: 'owner'; ownerData: OwnerData; adminData: null }
    | { role: null; adminData: null; ownerData: null };

const roleInFlight = new Map<string, Promise<ResolvedUserRole>>();
const roleCache = new Map<string, { value: ResolvedUserRole; expiresAt: number }>();
const ROLE_CACHE_TTL_MS = 5000;

export const clearRoleCache = (): void => {
    roleInFlight.clear();
    roleCache.clear();
};

export const resolveUserRole = async (email: string, uid?: string): Promise<ResolvedUserRole> => {
    const trimmedEmail = email.trim();
    const cacheKey = `${uid || ''}:${trimmedEmail}`;
    if (!trimmedEmail && !uid) {
        return { role: null, adminData: null, ownerData: null };
    }

    const cached = roleCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
        return cached.value;
    }

    const existingPromise = roleInFlight.get(cacheKey);
    if (existingPromise) {
        return existingPromise;
    }

    const promise = (async (): Promise<ResolvedUserRole> => {
        // 1. ตรวจสอบตรงจาก Document ID (uid) ก่อน (เร็วกว่า query index)
        if (uid) {
            const [adminDoc, ownerDoc] = await Promise.all([
                getDoc(doc(db, 'ADMIN', uid)),
                getDoc(doc(db, 'OWNER', uid)),
            ]);

            if (adminDoc.exists()) {
                const result: ResolvedUserRole = {
                    role: 'admin',
                    adminData: { id: adminDoc.id, ...adminDoc.data() } as AdminData,
                    ownerData: null,
                };
                roleCache.set(cacheKey, { value: result, expiresAt: Date.now() + ROLE_CACHE_TTL_MS });
                return result;
            }

            if (ownerDoc.exists()) {
                const result: ResolvedUserRole = {
                    role: 'owner',
                    ownerData: { id: ownerDoc.id, ...ownerDoc.data() } as OwnerData,
                    adminData: null,
                };
                roleCache.set(cacheKey, { value: result, expiresAt: Date.now() + ROLE_CACHE_TTL_MS });
                return result;
            }
        }

        // 2. Fallback: ค้นหาจากอีเมลสำหรับเอกสารเก่าที่ไม่ได้ใช้ uid เป็น Document ID
        if (!trimmedEmail) {
            return { role: null, adminData: null, ownerData: null };
        }

        const [adminSnap, ownerSnap] = await Promise.all([
            getDocs(query(collection(db, 'ADMIN'), where('Admin_email', '==', trimmedEmail), limit(1))),
            getDocs(query(collection(db, 'OWNER'), where('Owner_email', '==', trimmedEmail), limit(1))),
        ]);

        let result: ResolvedUserRole = { role: null, adminData: null, ownerData: null };

        if (!adminSnap.empty) {
            const docSnap = adminSnap.docs[0];
            result = {
                role: 'admin',
                adminData: { id: docSnap.id, ...docSnap.data() } as AdminData,
                ownerData: null,
            };
        } else if (!ownerSnap.empty) {
            const docSnap = ownerSnap.docs[0];
            result = {
                role: 'owner',
                ownerData: { id: docSnap.id, ...docSnap.data() } as OwnerData,
                adminData: null,
            };
        }

        roleCache.set(cacheKey, { value: result, expiresAt: Date.now() + ROLE_CACHE_TTL_MS });
        return result;
    })();

    roleInFlight.set(cacheKey, promise);
    try {
        return await promise;
    } finally {
        roleInFlight.delete(cacheKey);
    }
};

export const updatePasswordUser = async (user: User, newPassword: string): Promise<void> => {
    try {
        await updatePassword(user, newPassword);
    } catch (error) {
        console.error("Update Password Error:", error);
        throw error;
    }
};

export const reauthenticateAndChangePassword = async (
    user: User,
    currentPassword: string,
    newPassword: string
): Promise<void> => {
    if (!user.email) {
        throw new Error("ไม่พบอีเมลของบัญชีผู้ใช้");
    }
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
};

export const registerUser = async (email: string, password: string, name: string): Promise<User> => {
    try {
        const userCredential: UserCredential = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(userCredential.user, { displayName: name });
        return userCredential.user;
    } catch (error) {
        throw error;
    }
};

// สำหรับ Admin สร้างบัญชีให้ผู้อื่น (Owner หรือ Admin ใหม่) โดยไม่หลุดจากระบบ Admin เอง
export const adminCreateAccount = async (email: string, password: string, name: string): Promise<User> => {
    try {
        const userCredential: UserCredential = await createUserWithEmailAndPassword(secondaryAuth, email, password);
        await updateProfile(userCredential.user, { displayName: name });
        // หลังจากสร้างเสร็จให้ Sign out จาก secondary app ทันทีเพื่อไม่ให้ค้าง
        await signOut(secondaryAuth);
        return userCredential.user;
    } catch (error) {
        throw error;
    }
};

export const loginUser = async (email: string, password: string): Promise<User> => {
    try {
        await setPersistence(auth, browserSessionPersistence);
        const userCredential: UserCredential = await signInWithEmailAndPassword(auth, email, password);
        return userCredential.user;
    } catch (error) {
        console.error("Firebase Login Error Detail:", error);
        throw error;
    }
};

export const setAuthCookies = (role: 'admin' | 'owner'): void => {
    if (typeof document === 'undefined') return;
    const maxAge = 60 * 60 * 24 * 7; // 1 week
    document.cookie = `isLoggedIn=true; path=/; max-age=${maxAge}`;
    document.cookie = `userRole=${role}; path=/; max-age=${maxAge}`;
};

export const clearAuthCookies = (): void => {
    if (typeof document === 'undefined') return;
    document.cookie = "isLoggedIn=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;";
    document.cookie = "userRole=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;";
};

export const logoutUser = async (): Promise<void> => {
    try {
        clearRoleCache();
        clearAuthCookies();
        await signOut(auth);
    } catch (error) {
        throw error;
    }
};

export const resetpasswordUser = async (email: string): Promise<void> => {
    try {
        await sendPasswordResetEmail(auth, email);
    } catch (error) {
        throw error;
    }
};

const googleProvider = new GoogleAuthProvider();

export const loginWithGoogle = async (): Promise<User> => {
    try {
        const result: UserCredential = await signInWithPopup(auth, googleProvider);
        console.log("ล็อกอินด้วย Google สำเร็จ:", result.user.email);
        return result.user;
    } catch (error) {
        console.log("เกิดข้อผิดพลาดในการล็อกอินด้วย Google:", error);
        throw error;
    }
};

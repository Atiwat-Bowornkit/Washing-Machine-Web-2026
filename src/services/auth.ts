import { auth, secondaryAuth } from '@/lib/firebase';
import {
    createUserWithEmailAndPassword, 
    signInWithEmailAndPassword, 
    signOut, 
    sendPasswordResetEmail,
    GoogleAuthProvider, 
    signInWithPopup,
    updatePassword,
    User,
    UserCredential,
    updateProfile} from 'firebase/auth';

export const updatePasswordUser = async (user: User, newPassword: string): Promise<void> => {
    try {
        await updatePassword(user, newPassword);
    } catch (error) {
        console.error("Update Password Error:", error);
        throw error;
    }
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
        const userCredential: UserCredential = await signInWithEmailAndPassword(auth, email, password);
        return userCredential.user;
    } catch (error) {
        console.error("Firebase Login Error Detail:", error);
        throw error;
    }
};

export const logoutUser = async (): Promise<void> => {
    try {
        if (typeof document !== 'undefined') {
            document.cookie = "isLoggedIn=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;";
            document.cookie = "userRole=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;";
        }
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

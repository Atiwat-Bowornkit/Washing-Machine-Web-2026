import { auth } from '../../lib/firebase';

import {
    createUserWithEmailAndPassword, 
    signInWithEmailAndPassword, 
    signOut, 
    sendPasswordResetEmail,
    GoogleAuthProvider, 
    signInWithPopup,
    updatePassword} from 'firebase/auth';

export const updatePasswordUser = async (user, newPassword) => {
    try {
        await updatePassword(user, newPassword);
    } catch (error) {
        console.error("Update Password Error:", error);
        throw error
    }
};

export const registerUser = async (email, password, name) => {
    try {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);

        return userCredential.user
    } catch (error) {
        throw error
    }
};

export const loginUser = async (email, password) => {
    try {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        return userCredential.user
    } catch (error) {
        console.error("Firebase Login Error Detail:", error.code, error.message);
        throw error
    }
};

export const logoutUser = async () => {
    try {
        await signOut(auth);
    } catch (error) {
        throw error
    }
};

export const resetpasswordUser = async (email) => {
    try {
        await sendPasswordResetEmail(auth, email);
    } catch (error) {
        throw error
    }
};

const googleProvider = new GoogleAuthProvider();

export const loginWithGoogle = async () => {
    try {
        const result = await signInWithPopup(auth, googleProvider);
        console.log("ล็อกอินด้วย Google สำเร็จ:", result.user.email);
        return result.user;
    } catch (error) {
        console.log("เกิดข้อผิดพลาดในการล็อกอินด้วย Google:", error)
        throw error
    }
};

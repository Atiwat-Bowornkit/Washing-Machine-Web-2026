import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

// ตรวจสอบว่ามีการ Initialize แอปไปแล้วหรือยัง เพื่อป้องกัน Error ตอนที่ Next.js ทำ Hot Reload
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// สร้างแอปชุดที่สองสำหรับจัดการผู้ใช้โดย Admin (ป้องกันการหลุดจากระบบของ Admin เอง)
const secondaryApp = !getApps().find(a => a.name === 'secondary') 
  ? initializeApp(firebaseConfig, 'secondary') 
  : getApp('secondary');

// สร้าง Instance ของบริการต่างๆ ที่ต้องการใช้
const auth = getAuth(app);
const secondaryAuth = getAuth(secondaryApp);
const db = getFirestore(app);
const storage = getStorage(app);

export { app, auth, db, secondaryAuth, storage };
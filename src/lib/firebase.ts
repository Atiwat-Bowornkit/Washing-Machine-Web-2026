import { initializeApp, getApps, getApp } from "firebase/app";
import {
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  initializeAuth,
  type Auth,
} from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";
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

function createFirestoreClient(): Firestore {
  if (typeof window === "undefined") {
    return getFirestore(app);
  }
  try {
    // เปิด Firestore Persistent Cache (IndexedDB) แบบรองรับหลายแท็บ เพื่อให้ข้อมูลแคชข้ามการรีเฟรชหน้าได้
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    // Fallback กรณี Next.js HMR เรียกซ้ำหลัง Firestore ถูกเริ่มไปแล้ว หรือเบราว์เซอร์ปิดกั้น IndexedDB
    return getFirestore(app);
  }
}

function createAuthClient(): Auth {
  if (typeof window === "undefined") {
    return getAuth(app);
  }
  try {
    // เก็บ session แยกรายแท็บด้วย sessionStorage (เปิด/ก๊อปปี้ลิงก์ไปแท็บอื่นต้องล็อกอินใหม่)
    return initializeAuth(app, {
      persistence: browserSessionPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

// สร้าง Instance ของบริการต่างๆ ที่ต้องการใช้
const auth = createAuthClient();
const secondaryAuth = getAuth(secondaryApp);
const db = createFirestoreClient();
const storage = getStorage(app);

export { app, auth, db, secondaryAuth, storage };
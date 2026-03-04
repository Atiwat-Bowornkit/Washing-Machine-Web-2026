'use client'

import { db } from "./lib/firebase";
import { collection, addDoc } from "firebase/firestore";

export default function TestPage() {
  const testFirebase = async () => {
    try {
      const docRef = await addDoc(collection(db, "machines"), {
        name: "Test Machine 1",
        status: "available",
        timestamp: new Date()
      });
      alert("เชื่อมต่อสำเร็จ! ID เครื่องคือ: " + docRef.id);
    } catch (e) {
      console.error("Error: ", e);
      alert("เชื่อมต่อไม่สำเร็จ ลองเช็ค Console ดูครับ");
    }
  };

  return (
    <button onClick={testFirebase} className="p-4 bg-blue-500 text-white">
      คลิกเพื่อทดสอบ Firebase
    </button>
  );
}
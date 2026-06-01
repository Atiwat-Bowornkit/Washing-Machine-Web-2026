"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/services/AuthContext";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "../../../lib/firebase";

export default function ProfilePage() {
  const { user, ownerData, loading: authLoading } = useAuth();
  const [dormCount, setDormCount] = useState<number>(0);
  const [loadingExtra, setLoadingExtra] = useState<boolean>(true);

  useEffect(() => {
    async function fetchExtraData() {
      if (ownerData?.id) {
        try {
          const dormsQ = query(collection(db, 'DORMITORY'), where('Owner_ID', '==', ownerData.id));
          const dormsSnapshot = await getDocs(dormsQ);
          setDormCount(dormsSnapshot.size);
        } catch (error) {
          console.error("Error fetching dorm count:", error);
        } finally {
          setLoadingExtra(false);
        }
      } else if (!authLoading) {
        setLoadingExtra(false);
      }
    }

    fetchExtraData();
  }, [ownerData?.id, authLoading]);

  if (authLoading || loadingExtra) {
    return (
      <div className="bg-white block py-10 min-h-screen">
        <div className="max-w-2xl mx-auto">
          {/* Profile banner and avatar skeleton */}
          <div className="w-full relative">
            <div className="w-full bg-blue-600 h-48 rounded-t-lg animate-pulse"></div>
            <div className="absolute -bottom-16 left-5">
              <div className="bg-gray-200 border border-gray-300 h-36 w-40 rounded-lg shadow-md animate-pulse"></div>
            </div>
          </div>

          {/* Profile general information skeleton */}
          <div className="bg-white border border-gray-200 rounded-b-lg p-5 pt-20 flex flex-col shadow-sm">
            <div className="mb-2 bg-gray-200 h-8 w-40 animate-pulse rounded"></div>
            <div className="mb-1 bg-gray-200 h-5 w-96 animate-pulse rounded"></div>
            <div className="pt-8 flex gap-8">
              {[1, 2].map((i) => (
                <div key={i} className="flex flex-col">
                  <div className="mb-1 bg-gray-200 h-5 w-20 animate-pulse rounded"></div>
                  <div className="mb-1 bg-gray-200 h-5 w-16 animate-pulse rounded"></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!ownerData) {
    return <div className="text-center py-20 text-gray-500">ไม่พบข้อมูลโปรไฟล์ กรุณาเข้าสู่ระบบใหม่</div>;
  }

  return (
    <div className="bg-slate-50 block py-10 min-h-screen">
      <div className="max-w-2xl mx-auto">
        
        {/* Profile banner and avatar */}
        <div className="w-full relative">
          <div className="w-full h-48 rounded-t-lg bg-gradient-to-r from-blue-500 to-blue-700"></div>
          <div className="absolute -bottom-16 left-5">
            <img 
              src={user?.photoURL || "https://ui-avatars.com/api/?name=" + (ownerData.Owner_name || "Owner") + "&background=random&size=150"} 
              alt="Profile Avatar"
              className="bg-white border-2 border-white h-36 w-40 rounded-lg shadow-md object-cover" 
            />
          </div>
        </div>

        {/* Profile general information */}
        <div className="bg-white border border-gray-200 rounded-b-lg p-5 pt-20 flex flex-col shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <h1 className="text-2xl font-bold text-gray-800 mb-1">{ownerData.Owner_name || "ไม่ระบุชื่อ"}</h1>
              <p className="text-gray-600 mb-1">{ownerData.Owner_email || user?.email}</p>
            </div>
            <span className="bg-blue-100 text-blue-700 px-3 py-1 rounded-full text-sm font-medium">
              เจ้าของหอพัก (Owner)
            </span>
          </div>
          
          <div className="text-sm mt-2 text-gray-500">
            <div className="flex flex-row space-x-2 items-center">
              <i className="fa-solid fa-phone text-blue-500"></i>
              <span>{ownerData.Owner_phone || "ไม่ระบุเบอร์โทรศัพท์"}</span>
            </div>
          </div>

          <div className="pt-8 flex gap-8 border-b border-gray-100 pb-6">
            <div className="flex flex-col">
              <span className="font-bold text-gray-800">{dormCount}</span>
              <span className="text-sm text-gray-500">หอพักทั้งหมด</span>
            </div>
            <div className="flex flex-col">
              <span className="font-bold text-gray-800">Active</span>
              <span className="text-sm text-gray-500">สถานะบัญชี</span>
            </div>
          </div>
          
          <div className="py-5">
            <h2 className="text-lg font-semibold text-gray-800 mb-2">ที่อยู่ / ข้อมูลเพิ่มเติม</h2>
            <div className="text-gray-600 leading-relaxed bg-gray-50 p-4 rounded-md min-h-[100px]">
              {ownerData.Owner_address || "ไม่มีข้อมูลที่อยู่"}
            </div>
          </div>

          <div className="mt-4 p-4 bg-blue-50 border border-blue-100 rounded-lg">
            <p className="text-sm text-blue-800 flex items-center gap-2">
              <i className="fa-solid fa-circle-info"></i>
              หากต้องการแก้ไขข้อมูลส่วนตัว กรุณาติดต่อฝ่ายดูแลระบบ
            </p>
          </div>
        </div>

      </div>
    </div>
  );
}

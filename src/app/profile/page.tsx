"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/services/AuthContext";
import { collection, query, where, getDocs, doc, updateDoc } from "firebase/firestore";
import { db } from "../../../lib/firebase";
import { updatePasswordUser } from "@/services/auth";

export default function ProfilePage() {
  const { user, ownerData, loading: authLoading } = useAuth();
  const [dorms, setDorms] = useState<any[]>([]);
  const [loadingExtra, setLoadingExtra] = useState<boolean>(true);
  
  // Local state for profile data to ensure reactivity after saving
  const [profile, setProfile] = useState<any>(null);
  
  // State for Password visibility
  const [showPassword, setShowPassword] = useState(false);

  // State for Editing
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState({
    Owner_name: "",
    Owner_tel: "",
    Owner_address: "",
    Owner_password: ""
  });

  useEffect(() => {
    if (ownerData) {
      setProfile(ownerData);
      setFormData({
        Owner_name: ownerData.Owner_name || "",
        Owner_tel: ownerData.Owner_tel || ownerData.Owner_phone || "",
        Owner_address: ownerData.Owner_address || "",
        Owner_password: ownerData.Owner_password || ""
      });
    }
  }, [ownerData]);

  useEffect(() => {
    async function fetchExtraData() {
      if (ownerData?.id) {
        try {
          const dormsQ = query(collection(db, 'DORMITORY'), where('Owner_ID', '==', ownerData.id));
          const dormsSnapshot = await getDocs(dormsQ);
          const dormList = dormsSnapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
          }));
          setDorms(dormList);
        } catch (error) {
          console.error("Error fetching dorms:", error);
        } finally {
          setLoadingExtra(false);
        }
      } else if (!authLoading) {
        setLoadingExtra(false);
      }
    }

    fetchExtraData();
  }, [ownerData?.id, authLoading]);

  const handleSave = async () => {
    if (!ownerData?.id || !user) return;
    
    setIsSaving(true);
    try {
      // 1. Update Password in Firebase Auth if it has changed
      if (formData.Owner_password && formData.Owner_password !== profile.Owner_password) {
        try {
          await updatePasswordUser(user, formData.Owner_password);
          console.log("Firebase Auth password updated successfully");
        } catch (authError: any) {
          console.error("Auth Password Update Error:", authError);
          if (authError.code === 'auth/requires-recent-login') {
            alert("เพื่อความปลอดภัย กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่อีกครั้งก่อนทำการเปลี่ยนรหัสผ่าน");
            setIsSaving(false);
            return;
          }
          throw authError;
        }
      }

      // 2. Update Data in Firestore
      const ownerRef = doc(db, "OWNER", ownerData.id);
      const updateData = {
        Owner_name: formData.Owner_name,
        Owner_tel: formData.Owner_tel,
        Owner_address: formData.Owner_address,
        Owner_password: formData.Owner_password
      };
      
      await updateDoc(ownerRef, updateData);
      
      // Update local profile state immediately for reactivity
      setProfile((prev: any) => ({
        ...prev,
        ...updateData
      }));
      
      setIsEditing(false);
      alert("บันทึกข้อมูลเรียบร้อยแล้ว (รหัสผ่านสำหรับการเข้าระบบถูกอัปเดตแล้ว)");
    } catch (error) {
      console.error("Error updating profile:", error);
      alert("เกิดข้อผิดพลาดในการบันทึกข้อมูล");
    } finally {
      setIsSaving(false);
    }
  };

  if (authLoading || loadingExtra || !profile) {
    return (
      <div className="bg-slate-50 block py-10 min-h-screen">
        <div className="max-w-2xl mx-auto">
          {/* Profile avatar skeleton - Centered */}
          <div className="flex justify-center mb-6">
            <div className="bg-gray-200 border-4 border-white h-40 w-40 rounded-full shadow-md animate-pulse"></div>
          </div>

          {/* Profile general information skeleton */}
          <div className="bg-white border border-gray-200 rounded-xl p-8 flex flex-col shadow-sm">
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

  return (
    <div className="bg-slate-50 block py-10 min-h-screen">
      <div className="max-w-2xl mx-auto">
        
        {/* Profile avatar - Centered */}
        <div className="flex justify-center mb-6">
          <img 
            src={user?.photoURL || "https://ui-avatars.com/api/?name=" + (profile.Owner_name || "Owner") + "&background=random&size=160"} 
            alt="Profile Avatar"
            className="bg-white border-4 border-white h-40 w-40 rounded-full shadow-lg object-cover" 
          />
        </div>

        {/* Profile general information */}
        <div className="bg-white border border-gray-200 rounded-xl p-8 flex flex-col shadow-sm mb-6">
          <div className="flex justify-between items-start mb-6">
            <div className="flex-1 mr-4">
              {isEditing ? (
                <div className="flex flex-col gap-3">
                  <label className="text-sm font-semibold text-gray-600">ชื่อ-นามสกุล</label>
                  <input 
                    type="text"
                    className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-xl font-bold"
                    value={formData.Owner_name}
                    onChange={(e) => setFormData({...formData, Owner_name: e.target.value})}
                  />
                </div>
              ) : (
                <>
                  <h1 className="text-2xl font-bold text-gray-800 mb-1">{profile.Owner_name || "ไม่ระบุชื่อ"}</h1>
                  <p className="text-gray-600">{profile.Owner_email || user?.email}</p>
                </>
              )}
            </div>
            <div className="flex flex-col items-end gap-2">
              <span className="bg-blue-100 text-blue-700 px-3 py-1 rounded-full text-sm font-medium">
                เจ้าของหอพัก (Owner)
              </span>
              {!isEditing && (
                <button 
                  onClick={() => setIsEditing(true)}
                  className="text-blue-600 hover:text-blue-800 text-sm font-semibold flex items-center gap-1 transition-colors"
                >
                  <i className="fa-solid fa-pen-to-square"></i> แก้ไขโปรไฟล์
                </button>
              )}
            </div>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-gray-400 uppercase">เบอร์โทรศัพท์</label>
              {isEditing ? (
                <input 
                  type="text"
                  className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  value={formData.Owner_tel}
                  onChange={(e) => setFormData({...formData, Owner_tel: e.target.value})}
                  placeholder="เช่น 081-234-5678"
                />
              ) : (
                <div className="flex flex-row space-x-2 items-center text-gray-700">
                  <i className="fa-solid fa-phone text-blue-500"></i>
                  <span className="font-medium">{profile.Owner_tel || profile.Owner_phone || "ไม่ระบุเบอร์โทรศัพท์"}</span>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-gray-400 uppercase">รหัสผ่าน</label>
              <div className="relative">
                {isEditing ? (
                  <input 
                    type={showPassword ? "text" : "password"}
                    className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                    value={formData.Owner_password}
                    onChange={(e) => setFormData({...formData, Owner_password: e.target.value})}
                  />
                ) : (
                  <div className="flex items-center gap-2 text-gray-700">
                    <i className="fa-solid fa-key text-blue-500"></i>
                    <span className="font-medium font-mono">
                      {showPassword ? (profile.Owner_password || "••••••") : "••••••"}
                    </span>
                  </div>
                )}
                <button 
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
              </div>
            </div>
          </div>

          <div className="pt-6 flex gap-12 border-t border-gray-100 pb-6">
            <div className="flex flex-col">
              <span className="font-bold text-gray-800 text-xl">{dorms.length}</span>
              <span className="text-sm text-gray-500 font-medium">หอพักทั้งหมด</span>
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                <span className="font-bold text-gray-800 text-xl">Active</span>
              </div>
              <span className="text-sm text-gray-500 font-medium">สถานะบัญชี</span>
            </div>
          </div>
          
          <div className="py-6 border-t border-gray-100">
            <h2 className="text-lg font-semibold text-gray-800 mb-3">ที่อยู่ของเจ้าของ / ข้อมูลเพิ่มเติม</h2>
            {isEditing ? (
              <textarea 
                className="w-full p-4 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none min-h-[100px] text-gray-700"
                value={formData.Owner_address}
                onChange={(e) => setFormData({...formData, Owner_address: e.target.value})}
                placeholder="ระบุที่อยู่หรือข้อมูลติดต่อเพิ่มเติม..."
              />
            ) : (
              <div className="text-gray-600 leading-relaxed bg-gray-50 p-4 rounded-xl border border-gray-100 min-h-[80px]">
                {profile.Owner_address || "ไม่มีข้อมูลที่อยู่"}
              </div>
            )}
          </div>

          {isEditing && (
            <div className="mt-6 flex gap-3">
              <button 
                onClick={handleSave}
                disabled={isSaving}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl shadow-lg shadow-blue-200 transition-all disabled:opacity-50"
              >
                {isSaving ? "กำลังบันทึก..." : "บันทึกการเปลี่ยนแปลง"}
              </button>
              <button 
                onClick={() => {
                  setIsEditing(false);
                  setFormData({
                    Owner_name: profile.Owner_name || "",
                    Owner_tel: profile.Owner_tel || profile.Owner_phone || "",
                    Owner_address: profile.Owner_address || "",
                    Owner_password: profile.Owner_password || ""
                  });
                }}
                disabled={isSaving}
                className="px-6 bg-gray-100 hover:bg-gray-200 text-gray-600 font-bold py-3 rounded-xl transition-all disabled:opacity-50"
              >
                ยกเลิก
              </button>
            </div>
          )}
        </div>

        {/* Owned Dormitories Section */}
        <div className="bg-white border border-gray-200 rounded-xl p-8 flex flex-col shadow-sm">
          <h2 className="text-xl font-bold text-gray-800 mb-6 flex items-center gap-2">
            <i className="fa-solid fa-building text-blue-500"></i>
            ข้อมูลหอพักที่ดูแล
          </h2>
          
          {dorms.length === 0 ? (
            <div className="text-center py-10 text-gray-500 bg-gray-50 rounded-xl border border-dashed border-gray-300">
              ยังไม่มีข้อมูลหอพักในระบบ
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {dorms.map((dorm) => (
                <div key={dorm.id} className="p-5 bg-slate-50 rounded-xl border border-slate-100 hover:border-blue-200 transition-colors">
                  <h3 className="font-bold text-gray-800 text-lg mb-2">{dorm.Dormitory_name}</h3>
                  <div className="flex items-start gap-2 text-gray-600 text-sm">
                    <i className="fa-solid fa-location-dot mt-1 text-blue-500"></i>
                    <p className="leading-relaxed">{dorm.Dormitory_address || "ไม่มีข้อมูลที่อยู่"}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/services/AuthContext";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { updatePasswordUser } from "@/services/auth";
import { OwnerData, AdminData } from "@/types/database";

export default function ProfilePage() {
  const { user, ownerData, adminData, isAdmin, loading: authLoading } = useAuth();
  
  // Local state for profile data to ensure reactivity after saving
  const [profile, setProfile] = useState<OwnerData | AdminData | null>(null);
  
  // State for Password visibility
  const [showPassword, setShowPassword] = useState(false);

  // State for Editing
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    tel: "",
    address: "",
    New_password: ""
  });

  useEffect(() => {
    const data = isAdmin ? adminData : ownerData;
    if (data) {
      setProfile(data);
      setFormData({
        name: "",
        tel: "",
        address: isAdmin ? ((data as AdminData).Admin_address || "") : ((data as OwnerData).Owner_address || ""),
        New_password: ""
      });
    }
  }, [ownerData, adminData, isAdmin]);

  const handleSave = async () => {
    const currentData = isAdmin ? adminData : ownerData;
    if (!currentData?.id || !user) return;
    
    setIsSaving(true);
    try {
      // 1. Update Password in Firebase Auth if a new one is provided
      if (formData.New_password) {
        try {
          await updatePasswordUser(user, formData.New_password);
        } catch (authErr: unknown) {
          console.error("Auth Password Update Error:", authErr);
          if (authErr && typeof authErr === 'object' && 'code' in authErr && authErr.code === 'auth/requires-recent-login') {
            alert("เพื่อความปลอดภัย กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่อีกครั้งก่อนทำการเปลี่ยนรหัสผ่าน");
            setIsSaving(false);
            return;
          }
          throw authErr;
        }
      }

      // 2. Update Data in Firestore
      const docRef = doc(db, isAdmin ? "ADMIN" : "OWNER", currentData.id);
      const currentName = isAdmin ? ((profile as AdminData)?.Admin_name || "") : ((profile as OwnerData)?.Owner_name || "");
      const currentTel = isAdmin ? ((profile as AdminData)?.Admin_tel || "") : (((profile as OwnerData)?.Owner_tel || (profile as OwnerData)?.Owner_phone) || "");
      const currentAddress = isAdmin ? ((profile as AdminData)?.Admin_address || "") : ((profile as OwnerData)?.Owner_address || "");

      const finalName = formData.name.trim() ? formData.name.trim() : currentName;
      const finalTel = formData.tel.trim() ? formData.tel.trim() : currentTel;
      const finalAddress = formData.address.trim() ? formData.address.trim() : currentAddress;

      const updateData = isAdmin ? {
        Admin_name: finalName,
        Admin_tel: finalTel,
        Admin_address: finalAddress
      } : {
        Owner_name: finalName,
        Owner_tel: finalTel,
        Owner_address: finalAddress
      };
      
      await updateDoc(docRef, updateData);
      
      setProfile((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          ...updateData
        } as OwnerData | AdminData;
      });
      
      setIsEditing(false);
      setFormData({ name: "", tel: "", address: finalAddress, New_password: "" });
      alert("บันทึกข้อมูลเรียบร้อยแล้ว");
    } catch (error) {
      console.error("Error updating profile:", error);
      alert("เกิดข้อผิดพลาดในการบันทึกข้อมูล");
    } finally {
      setIsSaving(false);
    }
  };

  if (authLoading || !profile) {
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

  const displayName = isAdmin ? (profile as AdminData).Admin_name : ((profile as OwnerData).Owner_name || "ไม่ระบุชื่อ");
  const displayEmail = isAdmin ? (profile as AdminData).Admin_email : ((profile as OwnerData).Owner_email || user?.email);
  const displayTel = isAdmin ? (profile as AdminData).Admin_tel : ((profile as OwnerData).Owner_tel || (profile as OwnerData).Owner_phone);
  const displayAddress = isAdmin ? (profile as AdminData).Admin_address : (profile as OwnerData).Owner_address;

  return (
    <div className="bg-slate-50 block py-10 min-h-screen">
      <div className="max-w-2xl mx-auto">
        
        {/* Profile avatar - Centered */}
        <div className="flex justify-center mb-6">
          <img 
            src={user?.photoURL || "https://ui-avatars.com/api/?name=" + (displayName || "User") + "&background=random&size=160"} 
            alt="Profile Avatar"
            className="bg-white border-4 border-white h-40 w-40 rounded-full shadow-lg object-cover" 
          />
        </div>

        {/* Profile general information */}
        <div className="bg-white border border-gray-200 rounded-xl p-8 flex flex-col shadow-sm mb-6">
          {isEditing ? (
            <div className="flex flex-col gap-4 mb-6">
              <div className="flex justify-between items-center">
                <span className={`px-3 py-1 rounded-full text-sm font-medium ${isAdmin ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                  {isAdmin ? 'ผู้ดูแลระบบ (Admin)' : 'เจ้าของหอพัก (Owner)'}
                </span>
                <p className="text-sm text-gray-500">{displayEmail}</p>
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-gray-600">ชื่อ-นามสกุล</label>
                <input 
                  type="text"
                  className="w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-xl font-bold text-gray-800"
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  placeholder={displayName || "กรอกชื่อ-นามสกุล"}
                />
              </div>
            </div>
          ) : (
            <div className="flex justify-between items-start mb-6">
              <div className="flex-1 mr-4">
                <h1 className="text-2xl font-bold text-gray-800 mb-1">{displayName}</h1>
                <p className="text-gray-600">{displayEmail}</p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <span className={`px-3 py-1 rounded-full text-sm font-medium ${isAdmin ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                  {isAdmin ? 'ผู้ดูแลระบบ (Admin)' : 'เจ้าของหอพัก (Owner)'}
                </span>
                <button 
                  onClick={() => {
                    setFormData({
                      name: "",
                      tel: "",
                      address: displayAddress || "",
                      New_password: ""
                    });
                    setIsEditing(true);
                  }}
                  className="text-blue-600 hover:text-blue-800 text-sm font-semibold flex items-center gap-1 transition-colors"
                >
                  <i className="fa-solid fa-pen-to-square"></i> แก้ไขโปรไฟล์
                </button>
              </div>
            </div>
          )}
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-gray-400 uppercase">เบอร์โทรศัพท์</label>
              {isEditing ? (
                <input 
                  type="text"
                  className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  value={formData.tel}
                  onChange={(e) => setFormData({...formData, tel: e.target.value})}
                  placeholder={displayTel || "กรอกเบอร์โทรศัพท์ (เช่น 081-234-5678)"}
                />
              ) : (
                <div className="flex flex-row space-x-2 items-center text-gray-700">
                  <i className="fa-solid fa-phone text-blue-500"></i>
                  <span className="font-medium">{displayTel || "ไม่ระบุเบอร์โทรศัพท์"}</span>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-gray-400 uppercase">เปลี่ยนรหัสผ่านใหม่</label>
              <div className="relative">
                {isEditing ? (
                  <input 
                    type={showPassword ? "text" : "password"}
                    className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                    value={formData.New_password}
                    onChange={(e) => setFormData({...formData, New_password: e.target.value})}
                    placeholder="ปล่อยว่างหากไม่ต้องการเปลี่ยน"
                  />
                ) : (
                  <div className="flex items-center gap-2 text-gray-700">
                    <i className="fa-solid fa-key text-blue-500"></i>
                    <span className="font-medium font-mono">••••••••</span>
                  </div>
                )}
                {isEditing && (
                  <button 
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                  </button>
                )}
              </div>
            </div>
          </div>

          {!isAdmin && (
            <div className="pt-6 flex gap-12 border-t border-gray-100 pb-6">
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                  <span className="font-bold text-gray-800 text-xl">Active</span>
                </div>
                <span className="text-sm text-gray-500 font-medium">สถานะบัญชี</span>
              </div>
            </div>
          )}
          
          <div className="py-6 border-t border-gray-100">
            <h2 className="text-lg font-semibold text-gray-800 mb-3">ที่อยู่ / ข้อมูลเพิ่มเติม</h2>
            {isEditing ? (
              <textarea 
                className="w-full p-4 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none min-h-[100px] text-gray-700"
                value={formData.address}
                onChange={(e) => setFormData({...formData, address: e.target.value})}
                placeholder="ระบุที่อยู่หรือข้อมูลติดต่อเพิ่มเติม..."
              />
            ) : (
              <div className="text-gray-600 leading-relaxed bg-gray-50 p-4 rounded-xl border border-gray-100 min-h-[80px]">
                {displayAddress || "ไม่มีข้อมูลที่อยู่"}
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
                    name: "",
                    tel: "",
                    address: displayAddress || "",
                    New_password: ""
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

      </div>
    </div>
  );
}

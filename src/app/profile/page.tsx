"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useState, useRef } from "react";
import { useAuth } from "@/services/AuthContext";
import { collection, query, where, getDocs, doc, updateDoc, GeoPoint, documentId } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { updatePasswordUser } from "@/services/auth";
import { OwnerData, AdminData, DormitoryData } from "@/types/database";
import { fetchOwnerDormitoryIds, extractCoordinates } from "@/lib/dormitoryUtils";

export default function ProfilePage() {
  const { user, ownerData, adminData, isAdmin, loading: authLoading } = useAuth();
  const [dorms, setDorms] = useState<DormitoryData[]>([]);
  const [loadingExtra, setLoadingExtra] = useState<boolean>(true);
  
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

  // State for Editing Dormitories
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const [editingDorm, setEditingDorm] = useState<DormitoryData | null>(null);
  const [dormForm, setDormForm] = useState({
    Dormitory_name: "",
    Dormitory_address: "",
    Dormitory_image_url: "",
    Dormitory_lat: null as number | null,
    Dormitory_lng: null as number | null
  });
  const [isSavingDorm, setIsSavingDorm] = useState(false);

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

  useEffect(() => {
    async function fetchExtraData() {
      if (isAdmin) {
        setLoadingExtra(false);
        return;
      }

      if (ownerData?.id) {
        try {
          // ดึง Dormitory IDs ผ่าน OWNER_SHIP และ DORMITORY
          const dormIds = await fetchOwnerDormitoryIds(ownerData.id);
          
          if (dormIds.length === 0) {
            setDorms([]);
            setLoadingExtra(false);
            return;
          }

          const dormList: DormitoryData[] = [];
          for (let i = 0; i < dormIds.length; i += 30) {
            const chunk = dormIds.slice(i, i + 30);
            const dormsSnap = await getDocs(query(collection(db, 'DORMITORY'), where(documentId(), 'in', chunk)));
            dormsSnap.forEach(d => {
              const data = d.data() as DormitoryData;
              const coords = extractCoordinates(data.Dormitory_location, data.Dormitory_lat, data.Dormitory_lng);
              dormList.push({
                ...data,
                id: d.id,
                Dormitory_lat: coords.lat,
                Dormitory_lng: coords.lng
              });
            });
          }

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
  }, [ownerData?.id, authLoading, isAdmin]);

  useEffect(() => {
    if (!editingDorm) return;

    let mapInstance: any = null;
    let markerInstance: any = null;

    const initMap = async () => {
      const loadLeaflet = () => {
        return new Promise<any>((resolve) => {
          if ((window as any).L) {
            resolve((window as any).L);
            return;
          }
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
          document.head.appendChild(link);

          const script = document.createElement('script');
          script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
          script.onload = () => resolve((window as any).L);
          document.head.appendChild(script);
        });
      };

      const L = await loadLeaflet();
      const mapContainer = document.getElementById('dorm-edit-map');
      if (!mapContainer) return;

      const initialLat = dormForm.Dormitory_lat;
      const initialLng = dormForm.Dormitory_lng;
      const hasCoordinates = !!(initialLat && initialLng);

      const defaultLat = 13.7563;
      const defaultLng = 100.5018;

      const mapLat = initialLat || defaultLat;
      const mapLng = initialLng || defaultLng;
      const zoomLevel = hasCoordinates ? 16 : 10;

      mapInstance = L.map('dorm-edit-map').setView([mapLat, mapLng], zoomLevel);
      mapRef.current = mapInstance;

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors'
      }).addTo(mapInstance);

      delete L.Icon.Default.prototype._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
        iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
        shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
      });

      const updateMarker = (latVal: number, lngVal: number) => {
        if (markerInstance) {
          markerInstance.setLatLng([latVal, lngVal]);
        } else {
          markerInstance = L.marker([latVal, lngVal], { draggable: true }).addTo(mapInstance);
          markerInstance.on('dragend', () => {
            const position = markerInstance.getLatLng();
            setDormForm(prev => ({
              ...prev,
              Dormitory_lat: parseFloat(position.lat.toFixed(6)),
              Dormitory_lng: parseFloat(position.lng.toFixed(6))
            }));
          });
        }
        markerRef.current = markerInstance;
      };

      if (hasCoordinates) {
        updateMarker(mapLat, mapLng);
      } else {
        if (navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(
            (position) => {
              const currentLat = parseFloat(position.coords.latitude.toFixed(6));
              const currentLng = parseFloat(position.coords.longitude.toFixed(6));
              
              setDormForm(prev => ({
                ...prev,
                Dormitory_lat: currentLat,
                Dormitory_lng: currentLng
              }));

              if (mapInstance) {
                mapInstance.setView([currentLat, currentLng], 16);
                updateMarker(currentLat, currentLng);
              }
            },
            (error) => {
              console.log("Geolocation error:", error);
            },
            { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
          );
        }
      }

      mapInstance.on('click', (e: any) => {
        const { lat, lng } = e.latlng;
        const newLat = parseFloat(lat.toFixed(6));
        const newLng = parseFloat(lng.toFixed(6));

        setDormForm(prev => ({
          ...prev,
          Dormitory_lat: newLat,
          Dormitory_lng: newLng
        }));

        if (markerInstance) {
          markerInstance.setLatLng([newLat, newLng]);
        } else {
          markerInstance = L.marker([newLat, newLng], { draggable: true }).addTo(mapInstance);
          markerInstance.on('dragend', () => {
            const position = markerInstance.getLatLng();
            setDormForm(prev => ({
              ...prev,
              Dormitory_lat: parseFloat(position.lat.toFixed(6)),
              Dormitory_lng: parseFloat(position.lng.toFixed(6))
            }));
          });
        }
        markerRef.current = markerInstance;
      });
    };

    const timer = setTimeout(() => {
      initMap();
    }, 300);

    return () => {
      clearTimeout(timer);
      if (mapInstance) {
        mapInstance.remove();
      }
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingDorm]);

  const handleGetCurrentLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const lat = parseFloat(position.coords.latitude.toFixed(6));
          const lng = parseFloat(position.coords.longitude.toFixed(6));
          
          setDormForm(prev => ({
            ...prev,
            Dormitory_lat: lat,
            Dormitory_lng: lng
          }));

          const map = mapRef.current;
          const L = (window as any).L;
          if (map && L) {
            map.setView([lat, lng], 16);
            if (markerRef.current) {
              markerRef.current.setLatLng([lat, lng]);
            } else {
              const marker = L.marker([lat, lng], { draggable: true }).addTo(map);
              marker.on('dragend', () => {
                const pos = marker.getLatLng();
                setDormForm(prev => ({
                  ...prev,
                  Dormitory_lat: parseFloat(pos.lat.toFixed(6)),
                  Dormitory_lng: parseFloat(pos.lng.toFixed(6))
                }));
              });
              markerRef.current = marker;
            }
          }
        },
        (error) => {
          alert("ไม่สามารถเข้าถึงตำแหน่งของคุณได้: " + error.message);
        },
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
      );
    } else {
      alert("เบราว์เซอร์ของคุณไม่สนับสนุนการระบุตำแหน่ง");
    }
  };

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

  const handleEditDormClick = (dorm: DormitoryData) => {
    setEditingDorm(dorm);
    const coords = extractCoordinates(dorm.Dormitory_location, dorm.Dormitory_lat, dorm.Dormitory_lng);
    setDormForm({
      Dormitory_name: dorm.Dormitory_name || "",
      Dormitory_address: dorm.Dormitory_address || "",
      Dormitory_image_url: dorm.Dormitory_image_url || "",
      Dormitory_lat: coords.lat,
      Dormitory_lng: coords.lng
    });
  };

  const handleSaveDormEdit = async () => {
    if (!editingDorm) return;
    if (!dormForm.Dormitory_name.trim()) {
      alert("กรุณากรอกชื่อหอพัก");
      return;
    }
    setIsSavingDorm(true);
    try {
      const dormRef = doc(db, 'DORMITORY', editingDorm.id);
      const hasCoords = dormForm.Dormitory_lat !== null && dormForm.Dormitory_lng !== null;
      const locationGeoPoint = hasCoords ? new GeoPoint(Number(dormForm.Dormitory_lat), Number(dormForm.Dormitory_lng)) : null;

      const updateData = {
        Dormitory_name: dormForm.Dormitory_name.trim(),
        Dormitory_address: dormForm.Dormitory_address.trim(),
        Dormitory_image_url: dormForm.Dormitory_image_url.trim() || null,
        Dormitory_location: locationGeoPoint,
        Dormitory_lat: dormForm.Dormitory_lat,
        Dormitory_lng: dormForm.Dormitory_lng
      };

      await updateDoc(dormRef, updateData);

      setDorms(prev => 
        prev.map(d => 
          d.id === editingDorm.id 
            ? { ...d, ...updateData } 
            : d
        )
      );

      setEditingDorm(null);
      alert("บันทึกข้อมูลหอพักเรียบร้อยแล้ว");
    } catch (error) {
      console.error("Error updating dormitory:", error);
      alert("เกิดข้อผิดพลาดในการบันทึกข้อมูลหอพัก");
    } finally {
      setIsSavingDorm(false);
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

        {/* Owned Dormitories Section - Only for Owner */}
        {!isAdmin && (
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
                  <div key={dorm.id} className="p-5 bg-slate-50 rounded-xl border border-slate-100 hover:border-blue-200 transition-colors relative flex gap-4">
                    {dorm.Dormitory_image_url ? (
                      <img 
                        src={dorm.Dormitory_image_url} 
                        alt={dorm.Dormitory_name} 
                        className="w-20 h-20 object-cover rounded-lg border border-gray-200 flex-shrink-0" 
                      />
                    ) : (
                      <div className="w-20 h-20 bg-gray-200 flex items-center justify-center rounded-lg border border-gray-200 text-gray-400 flex-shrink-0">
                        <i className="fa-solid fa-image text-2xl"></i>
                      </div>
                    )}
                    <div className="flex-1">
                      <div className="flex justify-between items-start mb-2">
                        <h3 className="font-bold text-gray-800 text-lg">{dorm.Dormitory_name}</h3>
                        <button 
                          onClick={() => handleEditDormClick(dorm)}
                          className="text-blue-600 hover:text-blue-800 text-sm font-semibold flex items-center gap-1 transition-colors"
                        >
                          <i className="fa-solid fa-pen-to-square"></i> แก้ไข
                        </button>
                      </div>
                      <div className="flex items-start gap-2 text-gray-600 text-sm">
                        <i className="fa-solid fa-location-dot mt-1 text-blue-500"></i>
                        <p className="leading-relaxed">{dorm.Dormitory_address || "ไม่มีข้อมูลที่อยู่"}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

      </div>

      {/* Edit Dormitory Modal */}
      {editingDorm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-xl overflow-y-auto max-h-[90vh] animate-in fade-in zoom-in duration-200">
            <div className="flex justify-between items-center px-6 py-4 border-b border-gray-100">
              <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                <i className="fa-solid fa-building text-blue-500"></i>
                แก้ไขข้อมูลหอพัก
              </h2>
              <button 
                onClick={() => setEditingDorm(null)}
                className="text-gray-400 hover:text-gray-600 text-2xl outline-none"
              >
                &times;
              </button>
            </div>
            
            <div className="p-6 flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-gray-600">ชื่อหอพัก</label>
                <input 
                  type="text"
                  required
                  className="w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-gray-700"
                  value={dormForm.Dormitory_name}
                  onChange={(e) => setDormForm({...dormForm, Dormitory_name: e.target.value})}
                  placeholder="เช่น หอพักสตรีวิไล"
                />
              </div>
              
              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-gray-600">ที่อยู่หอพัก</label>
                <textarea 
                  required
                  className="w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none min-h-[80px] text-gray-700"
                  value={dormForm.Dormitory_address}
                  onChange={(e) => setDormForm({...dormForm, Dormitory_address: e.target.value})}
                  placeholder="กรอกที่อยู่หอพักโดยละเอียด..."
                />
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-gray-600">Dormitory_image_url</label>
                <input 
                  type="text"
                  className="w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-gray-700"
                  value={dormForm.Dormitory_image_url}
                  onChange={(e) => setDormForm({...dormForm, Dormitory_image_url: e.target.value})}
                  placeholder="เช่น /picture/dorm.jpg หรือ https://example.com/image.jpg"
                />
                {dormForm.Dormitory_image_url && (
                  <div className="mt-2 w-full h-40 rounded-xl overflow-hidden border border-gray-200 bg-gray-50">
                    <img 
                      src={dormForm.Dormitory_image_url} 
                      alt="Dormitory Preview" 
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = "https://placehold.co/600x400/f1f5f9/94a3b8?text=Image+Not+Found";
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-gray-600">ตำแหน่งพิกัดหอพัก (ละติจูด, ลองจิจูด)</label>
                <div className="flex gap-2">
                  <input 
                    type="number"
                    step="any"
                    placeholder="Latitude (ละติจูด)"
                    className="flex-1 p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-gray-700 text-sm"
                    value={dormForm.Dormitory_lat ?? ""}
                    onChange={(e) => setDormForm({...dormForm, Dormitory_lat: e.target.value ? Number(e.target.value) : null})}
                  />
                  <input 
                    type="number"
                    step="any"
                    placeholder="Longitude (ลองจิจูด)"
                    className="flex-1 p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-gray-700 text-sm"
                    value={dormForm.Dormitory_lng ?? ""}
                    onChange={(e) => setDormForm({...dormForm, Dormitory_lng: e.target.value ? Number(e.target.value) : null})}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleGetCurrentLocation}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-600 font-bold rounded-xl text-sm transition-all shadow-sm"
                  style={{ marginTop: '4px' }}
                >
                  <i className="fa-solid fa-location-crosshairs text-blue-500"></i> ใช้ตำแหน่งปัจจุบันของฉัน
                </button>
                <p className="text-xs text-gray-500">หรือคลิก/ลากพินบนแผนที่เพื่อระบุตำแหน่งพิกัดหอพัก</p>
                <div 
                  id="dorm-edit-map" 
                  style={{ 
                    height: '220px', 
                    width: '100%', 
                    borderRadius: '12px', 
                    border: '1px solid #cbd5e1', 
                    marginTop: '4px',
                    zIndex: 1
                  }}
                ></div>
              </div>
            </div>
            
            <div className="px-6 py-4 bg-gray-50 flex justify-end gap-3 border-t border-gray-100">
              <button 
                onClick={() => setEditingDorm(null)}
                disabled={isSavingDorm}
                className="px-5 py-2.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-600 font-bold rounded-xl transition-all disabled:opacity-50"
              >
                ยกเลิก
              </button>
              <button 
                onClick={handleSaveDormEdit}
                disabled={isSavingDorm || !dormForm.Dormitory_name.trim()}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-lg shadow-blue-200 transition-all disabled:opacity-50"
              >
                {isSavingDorm ? "กำลังบันทึก..." : "บันทึกข้อมูล"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

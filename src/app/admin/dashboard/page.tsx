'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import '@/components/styles/dashboard.css';
import '@/components/styles/report.css'; 
import { collection, getDocs, query, where, doc, updateDoc, deleteDoc, onSnapshot, addDoc, setDoc, GeoPoint, documentId, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/services/AuthContext';
import { adminCreateAccount } from '@/services/auth';
import { OwnerData, DormitoryData, WasherData, WasherTypeData, parseWasherStatus, formatWasherStatusLabel } from '@/types/database';
import { fetchOwnerDormitoryIds, extractCoordinates, fetchWasherTypesMap } from '@/lib/dormitoryUtils';

type ViewLevel = 'owners' | 'dorms' | 'washers';

export default function AdminDashboardPage() {
  const router = useRouter();
  const { adminData } = useAuth();
  const [stats, setStats] = useState({ totalOwners: 0, totalDorms: 0, totalWashers: 0 });
  const [loading, setLoading] = useState(true);
  
  // Navigation State
  const [viewLevel, setViewLevel] = useState<ViewLevel>('owners');
  const [selectedOwner, setSelectedOwner] = useState<OwnerData | null>(null);
  const [selectedDorm, setSelectedDorm] = useState<DormitoryData | null>(null);
  
  // Data State
  const [owners, setOwners] = useState<OwnerData[]>([]);
  const [dorms, setDorms] = useState<DormitoryData[]>([]);
  const [washers, setWashers] = useState<WasherData[]>([]);
  const [washerTypes, setWasherTypes] = useState<Map<string, WasherTypeData>>(new Map());
  const [dataLoading, setDataLoading] = useState(false);

  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'add' | 'edit'>('add');
  const [editType, setEditType] = useState<ViewLevel | null>(null);
  const [editItem, setEditItem] = useState<OwnerData | DormitoryData | WasherData | null>(null);
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Stats Fetch & Washer Types
  useEffect(() => {
    fetchWasherTypesMap().then(setWasherTypes).catch(err => console.error("Error loading washer types:", err));

    const fetchStats = async () => {
      try {
        const ownersSnap = await getDocs(collection(db, 'OWNER'));
        const dormsSnap = await getDocs(collection(db, 'DORMITORY'));
        const washersSnap = await getDocs(collection(db, 'WASHER'));
        setStats({
          totalOwners: ownersSnap.size,
          totalDorms: dormsSnap.size,
          totalWashers: washersSnap.size
        });
      } catch (error) {
        console.error("Error fetching admin stats:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchStats();
  }, [viewLevel]);

  // Data Fetching
  useEffect(() => {
    if (loading || !adminData) return;

    setDataLoading(true);
    let unsubscribe = () => {};

    if (viewLevel === 'owners') {
      unsubscribe = onSnapshot(collection(db, 'OWNER'), (snapshot) => {
        setOwners(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as OwnerData)));
        setDataLoading(false);
      });
    } else if (viewLevel === 'dorms' && selectedOwner) {
      const fetchOwnerDorms = async () => {
        try {
          const dormIds = await fetchOwnerDormitoryIds(selectedOwner.id);
          if (dormIds.length === 0) {
            setDorms([]);
            setDataLoading(false);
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
        } catch (err) {
          console.error("Error loading dorms:", err);
        } finally {
          setDataLoading(false);
        }
      };

      fetchOwnerDorms();
      // Listen to DORMITORY changes
      unsubscribe = onSnapshot(collection(db, 'DORMITORY'), () => {
        fetchOwnerDorms();
      });
    } else if (viewLevel === 'washers' && selectedDorm) {
      const q = query(collection(db, 'WASHER'), where('Dormitory_ID', '==', selectedDorm.id));
      unsubscribe = onSnapshot(q, (snapshot) => {
        setWashers(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as WasherData)));
        setDataLoading(false);
      });
    }

    return () => unsubscribe();
  }, [viewLevel, selectedOwner, selectedDorm, loading, adminData]);

  // Actions
  const handleOwnerClick = (owner: OwnerData) => { setSelectedOwner(owner); setViewLevel('dorms'); };
  const handleDormClick = (dorm: DormitoryData) => { setSelectedDorm(dorm); setViewLevel('washers'); };
  const navigateBack = (level: ViewLevel) => {
    if (level === 'owners') { setSelectedOwner(null); setSelectedDorm(null); }
    else if (level === 'dorms') { setSelectedDorm(null); }
    setViewLevel(level);
  };

  useEffect(() => {
    if (!isModalOpen || editType !== 'dorms') return;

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
      const mapContainer = document.getElementById('admin-dorm-map');
      if (!mapContainer) return;

      const initialLat = formData.lat;
      const initialLng = formData.lng;
      const hasCoordinates = !!(initialLat && initialLng);

      const defaultLat = 13.7563;
      const defaultLng = 100.5018;

      const mapLat = hasCoordinates ? Number(initialLat) : defaultLat;
      const mapLng = hasCoordinates ? Number(initialLng) : defaultLng;
      const zoomLevel = hasCoordinates ? 16 : 10;

      mapInstance = L.map('admin-dorm-map').setView([mapLat, mapLng], zoomLevel);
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
            setFormData(prev => ({
              ...prev,
              lat: position.lat.toFixed(6),
              lng: position.lng.toFixed(6)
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
              
              setFormData(prev => ({
                ...prev,
                lat: currentLat.toString(),
                lng: currentLng.toString()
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
        const newLat = lat.toFixed(6);
        const newLng = lng.toFixed(6);

        setFormData(prev => ({
          ...prev,
          lat: newLat,
          lng: newLng
        }));

        if (markerInstance) {
          markerInstance.setLatLng([lat, lng]);
        } else {
          markerInstance = L.marker([lat, lng], { draggable: true }).addTo(mapInstance);
          markerInstance.on('dragend', () => {
            const position = markerInstance.getLatLng();
            setFormData(prev => ({
              ...prev,
              lat: position.lat.toFixed(6),
              lng: position.lng.toFixed(6)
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
  }, [isModalOpen, editType]);

  const handleGetCurrentLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const lat = parseFloat(position.coords.latitude.toFixed(6));
          const lng = parseFloat(position.coords.longitude.toFixed(6));
          
          setFormData(prev => ({
            ...prev,
            lat: lat.toString(),
            lng: lng.toString()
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
                setFormData(prev => ({
                  ...prev,
                  lat: pos.lat.toFixed(6),
                  lng: pos.lng.toFixed(6)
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

  // CRUD Functions
  const openAddModal = () => {
    if (viewLevel === 'owners') {
      router.push('/admin/register');
      return;
    }
    setModalMode('add');
    setEditType(viewLevel);
    if (viewLevel === 'dorms') {
      setFormData({ name: '', address: '', image: '', lat: '', lng: '' });
    } else if (viewLevel === 'washers') {
      const typesList = Array.from(washerTypes.values());
      const firstType = typesList[0];
      setFormData({ 
        name: '', 
        type_id: firstType?.id || '',
        type: firstType?.Type_name || 'ฝาหน้า', 
        price: firstType?.Default_price?.toString() || '30', 
        status: '0' 
      });
    }
    setIsModalOpen(true);
  };

  const openEditModal = (item: OwnerData | DormitoryData | WasherData, type: ViewLevel) => {
    setModalMode('edit');
    setEditItem(item);
    setEditType(type);
    if (type === 'owners') {
      const owner = item as OwnerData;
      setFormData({ name: owner.Owner_name, tel: owner.Owner_tel || '', address: owner.Owner_address || '' });
    } else if (type === 'dorms') {
      const dorm = item as DormitoryData;
      const coords = extractCoordinates(dorm.Dormitory_location, dorm.Dormitory_lat, dorm.Dormitory_lng);
      setFormData({ 
        name: dorm.Dormitory_name, 
        address: dorm.Dormitory_address || '', 
        image: dorm.Dormitory_image_url || '', 
        lat: coords.lat?.toString() || '', 
        lng: coords.lng?.toString() || '' 
      });
    } else if (type === 'washers') {
      const washer = item as WasherData;
      const typeId = washer.Washer_Type_ID || washer.Washer_type_ID || '';
      const typeInfo = washerTypes.get(typeId);
      setFormData({ 
        name: washer.Washer_name, 
        type_id: typeId,
        type: typeInfo?.Type_name || washer.Washer_type || 'ฝาหน้า', 
        price: washer.Washer_price?.toString() || typeInfo?.Default_price?.toString() || '30', 
        status: washer.Washer_status?.toString() || '0' 
      });
    }
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      if (modalMode === 'edit') {
        if (editType === 'owners' && editItem) {
          await updateDoc(doc(db, "OWNER", editItem.id), {
            Owner_name: formData.name, 
            Owner_tel: formData.tel, 
            Owner_address: formData.address,
            updated_at: serverTimestamp()
          });
        } else if (editType === 'dorms' && editItem) {
          const hasCoords = !!(formData.lat && formData.lng);
          const locationGeoPoint = hasCoords ? new GeoPoint(Number(formData.lat), Number(formData.lng)) : null;

          await updateDoc(doc(db, "DORMITORY", editItem.id), {
            Dormitory_name: formData.name, 
            Dormitory_address: formData.address,
            Dormitory_image_url: formData.image.trim() || null,
            Dormitory_location: locationGeoPoint,
            Dormitory_lat: formData.lat ? Number(formData.lat) : null,
            Dormitory_lng: formData.lng ? Number(formData.lng) : null,
            updated_at: serverTimestamp()
          });
        } else if (editType === 'washers' && editItem) {
          await updateDoc(doc(db, "WASHER", editItem.id), {
            Washer_name: formData.name, 
            Washer_Type_ID: formData.type_id || null,
            Washer_type_ID: formData.type_id || null,
            Washer_type: formData.type, 
            Washer_price: Number(formData.price), 
            Washer_status: formData.status || '0',
            updated_at: serverTimestamp()
          });
        }
        alert('บันทึกการแก้ไขสำเร็จ');
      } else {
        if (editType === 'owners') {
          const user = await adminCreateAccount(formData.email, formData.password, formData.name);
          await setDoc(doc(db, "OWNER", user.uid), {
            Owner_ID: user.uid,
            Owner_name: formData.name,
            Owner_email: formData.email,
            Owner_tel: formData.tel,
            Owner_address: formData.address,
            created_at: serverTimestamp(),
            updated_at: serverTimestamp()
          });
        } else if (editType === 'dorms' && selectedOwner) {
          const hasCoords = !!(formData.lat && formData.lng);
          const locationGeoPoint = hasCoords ? new GeoPoint(Number(formData.lat), Number(formData.lng)) : null;

          const dormDocRef = await addDoc(collection(db, "DORMITORY"), {
            Dormitory_name: formData.name,
            Dormitory_address: formData.address,
            Owner_ID: selectedOwner.id,
            Dormitory_image_url: formData.image.trim() || null,
            Dormitory_location: locationGeoPoint,
            Dormitory_lat: formData.lat ? Number(formData.lat) : null,
            Dormitory_lng: formData.lng ? Number(formData.lng) : null,
            created_at: serverTimestamp(),
            updated_at: serverTimestamp()
          });

          // บันทึกลง OWNER_SHIP ด้วย
          await addDoc(collection(db, "OWNER_SHIP"), {
            Owner_ID: selectedOwner.id,
            Dormitory_ID: dormDocRef.id,
            role: 'owner',
            created_at: serverTimestamp(),
            updated_at: serverTimestamp()
          });
        } else if (editType === 'washers' && selectedDorm) {
          await addDoc(collection(db, "WASHER"), {
            Washer_name: formData.name,
            Washer_Type_ID: formData.type_id || null,
            Washer_type_ID: formData.type_id || null,
            Washer_type: formData.type,
            Washer_price: Number(formData.price),
            Washer_status: '0',
            Dormitory_ID: selectedDorm.id,
            created_at: serverTimestamp(),
            updated_at: serverTimestamp()
          });
        }
        alert('เพิ่มข้อมูลสำเร็จ');
      }
      setIsModalOpen(false);
    } catch (err: unknown) {
      console.error("Error saving:", err);
      if (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === 'auth/email-already-in-use') {
        alert('เกิดข้อผิดพลาด: อีเมลนี้ถูกใช้งานไปแล้วในระบบ กรุณาใช้อีเมลอื่น หรือตรวจสอบในระบบว่าอีเมลนี้เคยลงทะเบียนไว้แล้ว');
      } else {
        alert('เกิดข้อผิดพลาด: ' + (err instanceof Error ? err.message : 'ไม่สามารถดำเนินการได้'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (item: OwnerData | DormitoryData | WasherData, type: ViewLevel) => {
    const name = type === 'owners' ? (item as OwnerData).Owner_name : 
                 type === 'dorms' ? (item as DormitoryData).Dormitory_name : (item as WasherData).Washer_name;
    const confirmMsg = type === 'owners' ? `ลบเจ้าของ ${name}?` : 
                       type === 'dorms' ? `ลบหอพัก ${name}?` : `ลบเครื่อง ${name}?`;
    if (window.confirm(confirmMsg)) {
      try {
        const collectionName = type === 'owners' ? 'OWNER' : type === 'dorms' ? 'DORMITORY' : 'WASHER';
        await deleteDoc(doc(db, collectionName, item.id));
        alert('ลบข้อมูลสำเร็จ');
      } catch (error) {
        console.error("Error deleting:", error);
        alert('เกิดข้อผิดพลาดในการลบ');
      }
    }
  };

  return (
    <div className="dashboard-wrapper">
      <div className="stats-grid">
        <div className="stat-card" onClick={() => navigateBack('owners')} style={{ cursor: 'pointer' }}>
          <div className="stat-header">
            <span className="stat-title">เจ้าของหอพัก</span>
            <div className="stat-icon" style={{ backgroundColor: '#dbeafe', color: '#2563eb' }}><i className="fa-solid fa-users"></i></div>
          </div>
          <p className="stat-value">{stats.totalOwners}</p>
        </div>
        <div className="stat-card">
          <div className="stat-header">
            <span className="stat-title">หอพักรวม</span>
            <div className="stat-icon" style={{ backgroundColor: '#fef3c7', color: '#d97706' }}><i className="fa-solid fa-building"></i></div>
          </div>
          <p className="stat-value">{stats.totalDorms}</p>
        </div>
        <div className="stat-card">
          <div className="stat-header">
            <span className="stat-title">เครื่องซักผ้ารวม</span>
            <div className="stat-icon" style={{ backgroundColor: '#dcfce7', color: '#16a34a' }}><i className="fa-solid fa-soap"></i></div>
          </div>
          <p className="stat-value">{stats.totalWashers}</p>
        </div>
      </div>

      <div className="content-grid" style={{ gridTemplateColumns: '1fr' }}>
        <div className="chart-card-new" style={{ padding: '24px' }}>
          
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              {viewLevel !== 'owners' && (
                <button 
                  onClick={() => navigateBack(viewLevel === 'washers' ? 'dorms' : 'owners')}
                  style={{ 
                    display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 14px', 
                    backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px',
                    color: '#475569', cursor: 'pointer', fontSize: '14px', fontWeight: '600',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.05)', transition: 'all 0.2s'
                  }}
                >
                  <i className="fa-solid fa-chevron-left"></i> ย้อนกลับ
                </button>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: '#64748b' }}>
                <span onClick={() => navigateBack('owners')} style={{ cursor: 'pointer', color: viewLevel === 'owners' ? '#1e293b' : '#3b82f6', fontWeight: viewLevel === 'owners' ? '700' : '500' }}>รายชื่อเจ้าของหอพัก</span>
                {selectedOwner && (
                  <>
                    <i className="fa-solid fa-chevron-right" style={{ fontSize: '10px' }}></i>
                    <span onClick={() => navigateBack('dorms')} style={{ cursor: 'pointer', color: viewLevel === 'dorms' ? '#1e293b' : '#3b82f6', fontWeight: viewLevel === 'dorms' ? '700' : '500' }}>{selectedOwner.Owner_name}</span>
                  </>
                )}
                {selectedDorm && (
                  <>
                    <i className="fa-solid fa-chevron-right" style={{ fontSize: '10px' }}></i>
                    <span style={{ color: '#1e293b', fontWeight: '700' }}>{selectedDorm.Dormitory_name}</span>
                  </>
                )}
              </div>
            </div>

            <button 
              onClick={openAddModal}
              style={{ 
                backgroundColor: '#3b82f6', color: 'white', border: 'none', 
                padding: '10px 20px', borderRadius: '12px', fontWeight: '700', cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 6px -1px rgba(59, 130, 246, 0.3)'
              }}
            >
              <i className="fa-solid fa-plus"></i> เพิ่ม{viewLevel === 'owners' ? 'เจ้าของ' : viewLevel === 'dorms' ? 'หอพัก' : 'เครื่องซักผ้า'}ใหม่
            </button>
          </div>

          <div className="table-wrapper">
            <table className="report-table">
              <thead className="report-thead">
                {viewLevel === 'owners' && (
                  <tr>
                    <th className="report-th">ชื่อเจ้าของ</th>
                    <th className="report-th">อีเมล</th>
                    <th className="report-th">เบอร์โทรศัพท์</th>
                    <th className="report-th">ที่อยู่</th>
                    <th className="report-th" style={{ textAlign: 'center' }}>จัดการ</th>
                  </tr>
                )}
                {viewLevel === 'dorms' && (
                  <tr>
                    <th className="report-th">ชื่อหอพัก</th>
                    <th className="report-th">ที่อยู่</th>
                    <th className="report-th" style={{ textAlign: 'center' }}>จัดการ</th>
                  </tr>
                )}
                {viewLevel === 'washers' && (
                  <tr>
                    <th className="report-th">ชื่อเครื่อง</th>
                    <th className="report-th">ประเภท</th>
                    <th className="report-th">ราคา</th>
                    <th className="report-th">สถานะ</th>
                    <th className="report-th" style={{ textAlign: 'center' }}>จัดการ</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {dataLoading ? (
                  <tr><td colSpan={5} style={{ textAlign: 'center', padding: '40px' }}>กำลังโหลดข้อมูล...</td></tr>
                ) : (
                  <>
                    {viewLevel === 'owners' && owners.map(owner => (
                      <tr key={owner.id} className="report-tr">
                        <td className="report-td" style={{ fontWeight: '600' }}>{owner.Owner_name}</td>
                        <td className="report-td">{owner.Owner_email}</td>
                        <td className="report-td">{owner.Owner_tel || '-'}</td>
                        <td className="report-td">{owner.Owner_address || '-'}</td>
                        <td className="report-td" style={{ textAlign: 'center' }}>
                          <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', alignItems: 'center' }}>
                            <button onClick={() => handleOwnerClick(owner)} className="view-btn" title="ดูหอพักในเครือ"><i className="fa-solid fa-building" style={{ marginRight: '6px' }}></i> ดูหอพัก</button>
                            <button onClick={() => openEditModal(owner, 'owners')} className="action-icon-btn" style={{ color: '#3b82f6', border: '1px solid #dbeafe', backgroundColor: '#f0f9ff' }} title="แก้ไขข้อมูล"><i className="fa-solid fa-pen"></i></button>
                            <button onClick={() => handleDelete(owner, 'owners')} className="action-icon-btn" style={{ color: '#ef4444', border: '1px solid #fee2e2', backgroundColor: '#fef2f2' }} title="ลบข้อมูล"><i className="fa-solid fa-trash"></i></button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {viewLevel === 'dorms' && dorms.map(dorm => (
                      <tr key={dorm.id} className="report-tr">
                        <td className="report-td" style={{ fontWeight: '600' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            {dorm.Dormitory_image_url ? (
                              <img 
                                src={dorm.Dormitory_image_url} 
                                alt={dorm.Dormitory_name} 
                                style={{ width: '40px', height: '40px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #cbd5e1' }} 
                              />
                            ) : (
                              <div style={{ width: '40px', height: '40px', backgroundColor: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px', border: '1px solid #cbd5e1', color: '#94a3b8' }}>
                                <i className="fa-solid fa-image" style={{ fontSize: '16px' }}></i>
                              </div>
                            )}
                            <span>{dorm.Dormitory_name}</span>
                          </div>
                        </td>
                        <td className="report-td">{dorm.Dormitory_address || '-'}</td>
                        <td className="report-td" style={{ textAlign: 'center' }}>
                          <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', alignItems: 'center' }}>
                            <button onClick={() => handleDormClick(dorm)} className="view-btn" title="ดูเครื่องซักผ้า"><i className="fa-solid fa-soap" style={{ marginRight: '6px' }}></i> ดูเครื่องซักผ้า</button>
                            <button onClick={() => openEditModal(dorm, 'dorms')} className="action-icon-btn" style={{ color: '#3b82f6', border: '1px solid #dbeafe', backgroundColor: '#f0f9ff' }} title="แก้ไขข้อมูล"><i className="fa-solid fa-pen"></i></button>
                            <button onClick={() => handleDelete(dorm, 'dorms')} className="action-icon-btn" style={{ color: '#ef4444', border: '1px solid #fee2e2', backgroundColor: '#fef2f2' }} title="ลบข้อมูล"><i className="fa-solid fa-trash"></i></button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {viewLevel === 'washers' && washers.map(washer => {
                      const statusKey = parseWasherStatus(washer.Washer_status);
                      const typeInfo = (washer.Washer_Type_ID || washer.Washer_type_ID) 
                        ? washerTypes.get(washer.Washer_Type_ID || washer.Washer_type_ID || '') 
                        : null;
                      const typeDisplayName = typeInfo 
                        ? `${typeInfo.Type_name} (${typeInfo.Capacity_kg} กก.)` 
                        : (washer.Washer_type || 'ฝาหน้า');
                      const displayPrice = washer.Washer_price ?? typeInfo?.Default_price ?? 30;

                      return (
                        <tr key={washer.id} className="report-tr">
                          <td className="report-td" style={{ fontWeight: '600' }}>{washer.Washer_name}</td>
                          <td className="report-td">{typeDisplayName}</td>
                          <td className="report-td">฿{displayPrice}</td>
                          <td className="report-td">
                            <span className={`status-pill ${statusKey}`} style={{ fontSize: '11px' }}>
                              {formatWasherStatusLabel(washer.Washer_status)}
                            </span>
                          </td>
                          <td className="report-td" style={{ textAlign: 'center' }}>
                            <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', alignItems: 'center' }}>
                              <button onClick={() => openEditModal(washer, 'washers')} className="action-icon-btn" style={{ color: '#3b82f6', border: '1px solid #dbeafe', backgroundColor: '#f0f9ff' }} title="แก้ไขข้อมูล"><i className="fa-solid fa-pen"></i></button>
                              <button onClick={() => handleDelete(washer, 'washers')} className="action-icon-btn" style={{ color: '#ef4444', border: '1px solid #fee2e2', backgroundColor: '#fef2f2' }} title="ลบข้อมูล"><i className="fa-solid fa-trash"></i></button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {((viewLevel === 'owners' && owners.length === 0) || (viewLevel === 'dorms' && dorms.length === 0) || (viewLevel === 'washers' && washers.length === 0)) && !dataLoading && (
                      <tr><td colSpan={5} style={{ textAlign: 'center', padding: '40px', color: '#94a3b8' }}>ไม่มีข้อมูลที่ต้องการแสดง</td></tr>
                    )}
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Edit/Add Modal */}
      {isModalOpen && (
        <div className="modal-overlay" onClick={() => setIsModalOpen(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '450px', overflowY: 'auto', maxHeight: '90vh' }}>
            <div className="modal-header">
              <h2>{modalMode === 'add' ? 'เพิ่ม' : 'แก้ไข'}ข้อมูล{editType === 'owners' ? 'เจ้าของ' : editType === 'dorms' ? 'หอพัก' : 'เครื่องซักผ้า'}</h2>
              <button className="close-btn" onClick={() => setIsModalOpen(false)}>×</button>
            </div>
            <form onSubmit={handleSave}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">ชื่อ{editType === 'owners' ? 'เจ้าของ' : editType === 'dorms' ? 'หอพัก' : 'เครื่องซักผ้า'}</label>
                  <input type="text" required className="form-input" value={formData.name || ''} onChange={e => setFormData({...formData, name: e.target.value})} />
                </div>
                
                {editType === 'owners' && (
                  <>
                    {modalMode === 'add' && (
                      <>
                        <div className="form-group">
                          <label className="form-label">อีเมล (ใช้เข้าสู่ระบบ)</label>
                          <input type="email" required className="form-input" value={formData.email || ''} onChange={e => setFormData({...formData, email: e.target.value})} />
                        </div>
                        <div className="form-group">
                          <label className="form-label">รหัสผ่าน</label>
                          <input type="password" required minLength={6} className="form-input" value={formData.password || ''} onChange={e => setFormData({...formData, password: e.target.value})} />
                        </div>
                      </>
                    )}
                    <div className="form-group">
                      <label className="form-label">เบอร์โทรศัพท์</label>
                      <input type="text" className="form-input" value={formData.tel || ''} onChange={e => setFormData({...formData, tel: e.target.value})} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">ที่อยู่</label>
                      <textarea className="form-input" value={formData.address || ''} onChange={e => setFormData({...formData, address: e.target.value})} />
                    </div>
                  </>
                )}

                {editType === 'dorms' && (
                  <>
                    <div className="form-group">
                      <label className="form-label">ที่อยู่หอพัก</label>
                      <textarea className="form-input" value={formData.address || ''} onChange={e => setFormData({...formData, address: e.target.value})} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Dormitory_image_url</label>
                      <input 
                        type="text" 
                        className="form-input" 
                        value={formData.image || ''} 
                        onChange={e => setFormData({...formData, image: e.target.value})} 
                        placeholder="เช่น /picture/dorm.jpg หรือ https://example.com/image.jpg"
                      />
                      {formData.image && (
                        <div style={{ marginTop: '8px', width: '100%', height: '160px', borderRadius: '8px', overflow: 'hidden', border: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
                          <img 
                            src={formData.image} 
                            alt="Preview" 
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = "https://placehold.co/600x400/f1f5f9/94a3b8?text=Image+Not+Found";
                            }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="form-group">
                      <label className="form-label">ตำแหน่งพิกัดหอพัก (ละติจูด, ลองจิจูด)</label>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <input 
                          type="number"
                          step="any"
                          placeholder="Latitude"
                          className="form-input"
                          style={{ flex: 1 }}
                          value={formData.lat || ''}
                          onChange={e => setFormData({...formData, lat: e.target.value})}
                        />
                        <input 
                          type="number"
                          step="any"
                          placeholder="Longitude"
                          className="form-input"
                          style={{ flex: 1 }}
                          value={formData.lng || ''}
                          onChange={e => setFormData({...formData, lng: e.target.value})}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleGetCurrentLocation}
                        className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-600 font-bold rounded-xl text-sm transition-all shadow-sm"
                        style={{ marginTop: '8px', cursor: 'pointer' }}
                      >
                        <i className="fa-solid fa-location-crosshairs text-blue-500"></i> ใช้ตำแหน่งปัจจุบันของฉัน
                      </button>
                      <p style={{ fontSize: '11px', color: '#64748b', margin: '4px 0 0 0' }}>หรือคลิก/ลากพินบนแผนที่เพื่อระบุตำแหน่งพิกัด</p>
                      <div 
                        id="admin-dorm-map" 
                        style={{ 
                          height: '200px', 
                          width: '100%', 
                          borderRadius: '8px', 
                          border: '1px solid #cbd5e1', 
                          marginTop: '8px',
                          zIndex: 1
                        }}
                      ></div>
                    </div>
                  </>
                )}

                {editType === 'washers' && (
                  <>
                    <div style={{ display: 'flex', gap: '12px' }}>
                      <div className="form-group" style={{ flex: 1 }}>
                        <label className="form-label">ประเภทเครื่องซักผ้า</label>
                        <select 
                          className="form-input" 
                          value={formData.type_id || ''} 
                          onChange={e => {
                            const selectedId = e.target.value;
                            const typeObj = washerTypes.get(selectedId);
                            setFormData({
                              ...formData, 
                              type_id: selectedId,
                              type: typeObj?.Type_name || 'ฝาหน้า',
                              price: typeObj ? typeObj.Default_price.toString() : (formData.price || '30')
                            });
                          }}
                        >
                          {washerTypes.size === 0 && (
                            <>
                              <option value="front">ฝาหน้า</option>
                              <option value="top">ฝาบน</option>
                            </>
                          )}
                          {Array.from(washerTypes.values()).map(t => (
                            <option key={t.id} value={t.id}>
                              {t.Type_name} ({t.Capacity_kg} กก.) - เริ่มต้น ฿{t.Default_price}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="form-group" style={{ flex: 1 }}>
                        <label className="form-label">ราคา</label>
                        <input type="number" className="form-input" value={formData.price || ''} onChange={e => setFormData({...formData, price: e.target.value})} />
                      </div>
                    </div>
                    {modalMode === 'edit' && (
                      <div className="form-group">
                        <label className="form-label">สถานะ</label>
                        <select className="form-input" value={formData.status || '0'} onChange={e => setFormData({...formData, status: e.target.value})}>
                          <option value="0">0 - พร้อมใช้งาน (ว่าง)</option>
                          <option value="1">1 - กำลังทำงาน (ไม่ว่าง)</option>
                          <option value="2">2 - ปิดปรับปรุง</option>
                        </select>
                      </div>
                    )}
                  </>
                )}
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
                <button type="button" className="delete-btn-text" onClick={() => setIsModalOpen(false)}>ยกเลิก</button>
                <button type="submit" disabled={isSubmitting} style={{ backgroundColor: '#3b82f6', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '8px', fontWeight: '600', cursor: 'pointer' }}>
                  {isSubmitting ? 'กำลังบันทึก...' : (modalMode === 'add' ? 'เพิ่มข้อมูล' : 'บันทึกการแก้ไข')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

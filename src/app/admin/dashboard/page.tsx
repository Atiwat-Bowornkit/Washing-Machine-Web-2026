'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import '@/components/styles/dashboard.css';
import '@/components/styles/report.css'; 
import { collection, query, where, doc, updateDoc, deleteDoc, onSnapshot, addDoc, setDoc, getDocs, writeBatch, serverTimestamp, getCountFromServer } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/services/AuthContext';
import LoadingSpinner from '@/components/LoadingSpinner';
import { adminCreateAccount } from '@/services/auth';
import { OwnerData, DormitoryData, WasherData, WasherTypeData, WasherBrandData, parseWasherStatus, formatWasherStatusLabel, BUSY, MAINTENANCE, washerStatusOf } from '@/types/database';
import { fetchOwnerDormitoryIds, fetchDormitoriesByIds, extractCoordinates, fetchWasherTypesMap, fetchWasherBrandsMap, recountWashers } from '@/lib/dormitoryUtils';
import { compressImageToDataUrl } from '@/lib/imageUtils';
import DormitoryMapPicker from '@/components/DormitoryMapPicker';
import AdminWasherSpecFields, {
  WasherSpecFormState,
  createInitialWasherSpecState,
  resolveAndQueueWasherSpecs,
} from '@/components/AdminWasherSpecFields';

type ViewLevel = 'owners' | 'dorms' | 'washers';

export default function AdminDashboardPage() {
  const router = useRouter();
  const { adminData } = useAuth();
  const [stats, setStats] = useState({ totalOwners: 0, totalDorms: 0, totalWashers: 0 });
  
  // Navigation State
  const [viewLevel, setViewLevel] = useState<ViewLevel>('owners');
  const [selectedOwner, setSelectedOwner] = useState<OwnerData | null>(null);
  const [selectedDorm, setSelectedDorm] = useState<DormitoryData | null>(null);
  
  // Data State
  const [owners, setOwners] = useState<OwnerData[]>([]);
  const [dorms, setDorms] = useState<DormitoryData[]>([]);
  const [washers, setWashers] = useState<WasherData[]>([]);
  const [washerTypes, setWasherTypes] = useState<Map<string, WasherTypeData>>(new Map());
  const [washerBrands, setWasherBrands] = useState<Map<string, WasherBrandData>>(new Map());
  const [dataLoading, setDataLoading] = useState(false);

  const dormFileInputRef = useRef<HTMLInputElement>(null);
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'add' | 'edit'>('add');
  const [editType, setEditType] = useState<ViewLevel | null>(null);
  const [editItem, setEditItem] = useState<OwnerData | DormitoryData | WasherData | null>(null);
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [showDormUrlInput, setShowDormUrlInput] = useState(false);
  const [dormImageError, setDormImageError] = useState('');
  const [washerSpec, setWasherSpec] = useState<WasherSpecFormState>(() =>
    createInitialWasherSpecState(new Map(), new Map())
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const refreshStats = useCallback(async () => {
    try {
      const [ownersCount, dormsCount, washersCount] = await Promise.all([
        getCountFromServer(collection(db, 'OWNER')),
        getCountFromServer(collection(db, 'DORMITORY')),
        getCountFromServer(collection(db, 'WASHER')),
      ]);
      setStats({
        totalOwners: ownersCount.data().count,
        totalDorms: dormsCount.data().count,
        totalWashers: washersCount.data().count,
      });
    } catch (error) {
      console.error("Error fetching admin stats:", error);
    }
  }, []);

  // Stats Fetch & Washer Types (โหลดแบบ parallel ไม่บล็อกการดึงตาราง Owners)
  useEffect(() => {
    if (!adminData) return;

    let cancelled = false;
    const initAdminMeta = async () => {
      try {
        const [typesMap, brandsMap, dormsCount, washersCount] = await Promise.all([
          fetchWasherTypesMap(),
          fetchWasherBrandsMap(),
          getCountFromServer(collection(db, 'DORMITORY')),
          getCountFromServer(collection(db, 'WASHER')),
        ]);
        if (!cancelled) {
          setWasherTypes(typesMap);
          setWasherBrands(brandsMap);
          setStats(prev => ({
            ...prev,
            totalDorms: dormsCount.data().count,
            totalWashers: washersCount.data().count,
          }));
        }
      } catch (err) {
        console.error("Error loading admin metadata:", err);
      }
    };

    initAdminMeta();
    return () => {
      cancelled = true;
    };
  }, [adminData]);

  // Data Fetching
  useEffect(() => {
    if (!adminData) return;

    setDataLoading(true);
    let unsubscribe = () => {};

    if (viewLevel === 'owners') {
      unsubscribe = onSnapshot(collection(db, 'OWNER'), (snapshot) => {
        setOwners(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as OwnerData)));
        setStats(prev => ({ ...prev, totalOwners: snapshot.size }));
        setDataLoading(false);
      });
    } else if (viewLevel === 'dorms' && selectedOwner) {
      let cancelled = false;
      const fetchOwnerDorms = async () => {
        try {
          const dormIds = await fetchOwnerDormitoryIds(selectedOwner.id);
          if (cancelled) return;
          if (dormIds.length === 0) {
            setDorms([]);
            setDataLoading(false);
            return;
          }
          const dormList = await fetchDormitoriesByIds(dormIds);
          if (!cancelled) {
            setDorms(dormList);
          }
        } catch (err) {
          console.error("Error loading dorms:", err);
        } finally {
          if (!cancelled) {
            setDataLoading(false);
          }
        }
      };

      fetchOwnerDorms();
      // ฟังเฉพาะสิทธิ์ OWNER_SHIP ของ Owner รายนี้แทนการฟัง DORMITORY ทั้งระบบ
      const ownershipQ = query(collection(db, 'OWNER_SHIP'), where('Owner_ID', '==', selectedOwner.id));
      const unsubOwnership = onSnapshot(ownershipQ, () => {
        fetchOwnerDorms();
      });
      unsubscribe = () => {
        cancelled = true;
        unsubOwnership();
      };
    } else if (viewLevel === 'washers' && selectedDorm) {
      const q = query(collection(db, 'WASHER'), where('Dormitory_ID', '==', selectedDorm.id));
      unsubscribe = onSnapshot(q, (snapshot) => {
        setWashers(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as WasherData)));
        setDataLoading(false);
      });
    }

    return () => unsubscribe();
  }, [viewLevel, selectedOwner, selectedDorm, adminData]);

  // Actions
  const handleOwnerClick = (owner: OwnerData) => { setSelectedOwner(owner); setViewLevel('dorms'); };
  const handleDormClick = (dorm: DormitoryData) => { setSelectedDorm(dorm); setViewLevel('washers'); };
  const navigateBack = (level: ViewLevel) => {
    if (level === 'owners') { setSelectedOwner(null); setSelectedDorm(null); }
    else if (level === 'dorms') { setSelectedDorm(null); }
    setViewLevel(level);
  };

  useEffect(() => {
    if (!isModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        setIsModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModalOpen, isSubmitting]);

  const handleDormImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      setDormImageError('ขนาดรูปภาพต้องไม่เกิน 10 MB');
      return;
    }
    if (!file.type.startsWith('image/')) {
      setDormImageError('กรุณาเลือกไฟล์รูปภาพที่ถูกต้อง (PNG, JPG, JPEG, WebP)');
      return;
    }

    setDormImageError('');
    try {
      const dataUrl = await compressImageToDataUrl(file, 800, 0.82);
      setFormData(prev => ({ ...prev, image: dataUrl }));
    } catch (err) {
      console.error('Dorm image compression error:', err);
      setDormImageError('ไม่สามารถประมวลผลรูปภาพได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      e.target.value = '';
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
      setShowDormUrlInput(false);
      setDormImageError('');
      setFormData({ name: '', address: '', image: '', lat: '', lng: '' });
    } else if (viewLevel === 'washers') {
      setFormData({
        name: '',
        status: '0',
      });
      setWasherSpec(createInitialWasherSpecState(washerTypes, washerBrands));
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
      setShowDormUrlInput(false);
      setDormImageError('');
      setFormData({ 
        name: dorm.Dormitory_name, 
        address: dorm.Dormitory_address || '', 
        image: dorm.Dormitory_image_url || '', 
        lat: coords.lat?.toString() || '', 
        lng: coords.lng?.toString() || '' 
      });
    } else if (type === 'washers') {
      const washer = item as WasherData;
      setFormData({
        name: washer.Washer_name,
        status: washerStatusOf(washer.Washer_status).toString(),
      });
      setWasherSpec(createInitialWasherSpecState(washerTypes, washerBrands, washer));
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
          const latNum = Number(formData.lat);
          const lngNum = Number(formData.lng);
          const hasCoords = Boolean(
            formData.lat &&
            formData.lng &&
            !Number.isNaN(latNum) &&
            !Number.isNaN(lngNum) &&
            Math.abs(latNum) <= 90 &&
            Math.abs(lngNum) <= 180
          );
          const dormPatch: Record<string, any> = {
            Dormitory_name: formData.name.trim(), 
            Dormitory_address: formData.address.trim(),
            Dormitory_image_url: formData.image.trim() || null,
            updated_at: serverTimestamp()
          };
          // เขียน Dormitory_location: { lat, lng } เฉพาะเมื่อมีพิกัดที่ถูกต้อง (ห้ามเขียน Dormitory_lat/lng หรือ null ทับ)
          if (hasCoords) {
            dormPatch.Dormitory_location = {
              lat: latNum,
              lng: lngNum
            };
          }

          await updateDoc(doc(db, "DORMITORY", editItem.id), dormPatch);
          setDorms(prev => prev.map(d => d.id === editItem.id ? { ...d, ...dormPatch } : d));
        } else if (editType === 'washers' && editItem) {
          const currentStatus = washerStatusOf((editItem as WasherData).Washer_status);
          const targetStatus = Number(formData.status || 0);

          if (targetStatus !== currentStatus && currentStatus === BUSY) {
            alert('ห้ามเปลี่ยนสถานะเครื่องตอนกำลังซัก');
            setIsSubmitting(false);
            return;
          }

          const batch = writeBatch(db);
          const resolved = resolveAndQueueWasherSpecs(washerSpec, washerTypes, washerBrands, batch);
          if (!resolved.ok) {
            alert(resolved.error);
            setIsSubmitting(false);
            return;
          }

          const updatePayload: Record<string, any> = {
            Washer_name: formData.name.trim(),
            Washer_price: resolved.data.washerPrice,
            Washer_duration: resolved.data.washerDuration,
            Washer_Type_ID: resolved.data.washerTypeId,
            Washer_Brand_ID: resolved.data.washerBrandId,
            updated_at: serverTimestamp()
          };
          if (targetStatus !== currentStatus) updatePayload.Washer_status = targetStatus;

          batch.update(doc(db, "WASHER", editItem.id), updatePayload);
          await batch.commit();

          if (targetStatus !== currentStatus) {
            const dormId = (editItem as WasherData).Dormitory_ID || selectedDorm?.id;
            if (dormId) await recountWashers(dormId);
          }

          if (resolved.data.createdType) {
            const createdType = resolved.data.createdType;
            setWasherTypes(prev => {
              const next = new Map(prev);
              next.set(createdType.id, createdType);
              return next;
            });
          }
          if (resolved.data.createdBrand) {
            const createdBrand = resolved.data.createdBrand;
            setWasherBrands(prev => {
              const next = new Map(prev);
              next.set(createdBrand.id, createdBrand);
              return next;
            });
          }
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
          const latNum = Number(formData.lat);
          const lngNum = Number(formData.lng);
          const hasCoords = Boolean(
            formData.lat &&
            formData.lng &&
            !Number.isNaN(latNum) &&
            !Number.isNaN(lngNum) &&
            Math.abs(latNum) <= 90 &&
            Math.abs(lngNum) <= 180
          );
          const batch = writeBatch(db);
          const dormDocRef = doc(collection(db, "DORMITORY"));

          const dormData: Record<string, any> = {
            Dormitory_ID: dormDocRef.id,
            Dormitory_name: formData.name.trim(),
            Dormitory_address: formData.address.trim(),
            Dormitory_image_url: formData.image.trim() || null,
            created_at: serverTimestamp(),
            updated_at: serverTimestamp()
          };
          if (hasCoords) {
            dormData.Dormitory_location = {
              lat: latNum,
              lng: lngNum
            };
          }
          batch.set(dormDocRef, dormData);

          // บันทึกลง OWNER_SHIP ด้วย ID = Owner_ID_Dormitory_ID
          const ownershipId = `${selectedOwner.id}_${dormDocRef.id}`;
          batch.set(doc(db, "OWNER_SHIP", ownershipId), {
            Ownership_ID: ownershipId,
            Owner_ID: selectedOwner.id,
            Dormitory_ID: dormDocRef.id,
            share_percentage: 100,
            role: 'owner',
            created_at: serverTimestamp(),
            updated_at: serverTimestamp()
          });

          await batch.commit();
        } else if (editType === 'washers' && selectedDorm) {
          const batch = writeBatch(db);
          const resolved = resolveAndQueueWasherSpecs(washerSpec, washerTypes, washerBrands, batch);
          if (!resolved.ok) {
            alert(resolved.error);
            setIsSubmitting(false);
            return;
          }

          const ref = doc(collection(db, "WASHER"));
          batch.set(ref, {
            Washer_ID: ref.id,
            Washer_name: formData.name.trim(),
            Washer_number: '01',
            Washer_price: resolved.data.washerPrice,
            Washer_duration: resolved.data.washerDuration,
            Washer_status: 0,
            Washer_command: 0,
            Washer_location: 'ชั้น 1',
            Dormitory_ID: selectedDorm.id,
            Washer_Type_ID: resolved.data.washerTypeId,
            Washer_Brand_ID: resolved.data.washerBrandId,
            Queue_count: 0,
            Clothes_detected: false,
            created_at: serverTimestamp(),
            updated_at: serverTimestamp()
          });

          await batch.commit();

          if (resolved.data.createdType) {
            const createdType = resolved.data.createdType;
            setWasherTypes(prev => {
              const next = new Map(prev);
              next.set(createdType.id, createdType);
              return next;
            });
          }
          if (resolved.data.createdBrand) {
            const createdBrand = resolved.data.createdBrand;
            setWasherBrands(prev => {
              const next = new Map(prev);
              next.set(createdBrand.id, createdBrand);
              return next;
            });
          }

          // อัปเดต DORMITORY.Washer_count
          await recountWashers(selectedDorm.id);
        }
        alert('เพิ่มข้อมูลสำเร็จ');
        refreshStats();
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
    // ตรวจสอบเงื่อนไขป้องกันการลบตามกฎความปลอดภัย
    if (type === 'owners') {
      const ownerId = item.id || (item as OwnerData).Owner_ID;
      const ownershipSnap = await getDocs(query(collection(db, 'OWNER_SHIP'), where('Owner_ID', '==', ownerId)));
      if (!ownershipSnap.empty) {
        alert(`ไม่สามารถลบเจ้าของหอพักได้ เนื่องจากยังมีหอพักในความดูแล (${ownershipSnap.size} หอพัก) กรุณาย้ายหรือลบหอพักก่อน`);
        return;
      }
    } else if (type === 'dorms') {
      const washersSnap = await getDocs(query(collection(db, 'WASHER'), where('Dormitory_ID', '==', item.id)));
      if (!washersSnap.empty) {
        alert(`ไม่สามารถลบหอพักได้ เนื่องจากยังมีเครื่องซักผ้าอยู่ในหอพักนี้ (${washersSnap.size} เครื่อง) กรุณาย้ายหรือลบเครื่องก่อน`);
        return;
      }
    } else if (type === 'washers') {
      const washer = item as WasherData;
      if (washer.id === '9RQXPbPJWmp9GGpsFQUw' || washer.Washer_ID === '9RQXPbPJWmp9GGpsFQUw') {
        alert('เครื่องนี้ผูกกับบอร์ด ESP32 จริง (9RQXPbPJWmp9GGpsFQUw) ห้ามลบเด็ดขาด');
        return;
      }
      if (washerStatusOf(washer.Washer_status) === BUSY) {
        alert('เครื่องกำลังทำงาน (ซักผ้าอยู่) ห้ามลบเครื่องซักผ้าขณะกำลังซัก');
        return;
      }
    }

    const name = type === 'owners' ? (item as OwnerData).Owner_name : 
                 type === 'dorms' ? (item as DormitoryData).Dormitory_name : (item as WasherData).Washer_name;
    const confirmMsg = type === 'owners' ? `ลบเจ้าของ ${name}?` : 
                       type === 'dorms' ? `ลบหอพัก ${name}?` : `ลบเครื่อง ${name}?`;
    if (window.confirm(confirmMsg)) {
      try {
        if (type === 'dorms') {
          const batch = writeBatch(db);
          batch.delete(doc(db, 'DORMITORY', item.id));
          const ownershipSnap = await getDocs(query(collection(db, 'OWNER_SHIP'), where('Dormitory_ID', '==', item.id)));
          ownershipSnap.forEach(d => batch.delete(d.ref));
          await batch.commit();
          setDorms(prev => prev.filter(d => d.id !== item.id));
        } else {
          const collectionName = type === 'owners' ? 'OWNER' : 'WASHER';
          await deleteDoc(doc(db, collectionName, item.id));
          if (type === 'washers') {
            const dormId = (item as WasherData).Dormitory_ID || selectedDorm?.id;
            if (dormId) await recountWashers(dormId);
          }
        }
        refreshStats();
        alert('ลบข้อมูลสำเร็จ');
      } catch (error) {
        console.error("Error deleting:", error);
        alert('เกิดข้อผิดพลาดในการลบ');
      }
    }
  };

  return (
    <div className="dashboard-wrapper admin-dashboard">
      <div style={{ marginBottom: '24px' }}>
        <h1 className="page-title">แดชบอร์ดผู้ดูแลระบบ</h1>
      </div>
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
                    <th className="report-th" style={{ textAlign: 'right' }}>จัดการ</th>
                  </tr>
                )}
                {viewLevel === 'dorms' && (
                  <tr>
                    <th className="report-th">ชื่อหอพัก</th>
                    <th className="report-th">ที่อยู่</th>
                    <th className="report-th" style={{ textAlign: 'right' }}>จัดการ</th>
                  </tr>
                )}
                {viewLevel === 'washers' && (
                  <tr>
                    <th className="report-th">ชื่อเครื่อง</th>
                    <th className="report-th">ประเภท</th>
                    <th className="report-th">ราคา</th>
                    <th className="report-th">สถานะ</th>
                    <th className="report-th" style={{ textAlign: 'right' }}>จัดการ</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {dataLoading ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                      <LoadingSpinner label="กำลังโหลดข้อมูล..." />
                    </td>
                  </tr>
                ) : (
                  <>
                    {viewLevel === 'owners' && owners.map(owner => (
                      <tr key={owner.id} className="report-tr">
                        <td className="report-td" style={{ fontWeight: '600' }}>{owner.Owner_name}</td>
                        <td className="report-td">{owner.Owner_email}</td>
                        <td className="report-td">{owner.Owner_tel || '-'}</td>
                        <td className="report-td">{owner.Owner_address || '-'}</td>
                        <td className="report-td" style={{ textAlign: 'right' }}>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', alignItems: 'center' }}>
                            <button onClick={() => handleOwnerClick(owner)} className="view-btn" title="ดูหอพักในเครือ"><i className="fa-solid fa-building" style={{ marginRight: '6px' }}></i> ดูหอพัก</button>
                            <button onClick={() => openEditModal(owner, 'owners')} className="action-icon-btn" style={{ color: '#3b82f6', border: '1px solid #dbeafe', backgroundColor: '#f0f9ff' }} title="แก้ไขข้อมูล"><i className="fa-solid fa-pen"></i></button>
                            <button onClick={() => handleDelete(owner, 'owners')} className="action-icon-btn" style={{ color: '#ef4444', border: '1px solid #fee2e2', backgroundColor: '#fef2f2' }} title="ลบข้อมูล"><i className="fa-solid fa-trash"></i></button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {viewLevel === 'dorms' && dorms.map(dorm => (
                      <tr key={dorm.id} className="report-tr">
                        <td className="report-td" style={{ fontWeight: '600' }}>{dorm.Dormitory_name}</td>
                        <td className="report-td">{dorm.Dormitory_address || '-'}</td>
                        <td className="report-td" style={{ textAlign: 'right' }}>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', alignItems: 'center' }}>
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
                          <td className="report-td" style={{ textAlign: 'right' }}>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', alignItems: 'center' }}>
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
        <div
          className="modal-overlay"
          style={{ padding: '16px', backdropFilter: 'blur(4px)', backgroundColor: 'rgba(15, 23, 42, 0.52)' }}
          onClick={() => !isSubmitting && setIsModalOpen(false)}
        >
          <div
            className="modal-content"
            onClick={e => e.stopPropagation()}
            style={{
              maxWidth: editType === 'dorms' ? '620px' : editType === 'washers' ? '560px' : '480px',
              width: '100%',
              maxHeight: '90vh',
              padding: 0,
              borderRadius: '16px',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              border: '1px solid #e2e8f0',
              boxShadow: '0 24px 48px -12px rgba(15, 23, 42, 0.22)'
            }}
          >
            <div
              className="modal-header"
              style={{
                padding: '18px 24px',
                borderBottom: '1px solid #f1f5f9',
                marginBottom: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexShrink: 0,
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '10px',
                    backgroundColor: '#eff6ff',
                    color: '#2563eb',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '16px',
                    flexShrink: 0
                  }}
                >
                  <i
                    className={
                      editType === 'owners'
                        ? 'fa-solid fa-user-tie'
                        : editType === 'dorms'
                          ? 'fa-solid fa-building'
                          : 'fa-solid fa-soap'
                    }
                  ></i>
                </div>
                <div>
                  <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                    {modalMode === 'add' ? 'เพิ่ม' : 'แก้ไข'}ข้อมูล
                    {editType === 'owners' ? 'เจ้าของหอพัก' : editType === 'dorms' ? 'หอพัก' : 'เครื่องซักผ้า'}
                  </h2>
                  <p style={{ fontSize: '12.5px', color: '#64748b', margin: '2px 0 0 0' }}>
                    {modalMode === 'add' ? 'กรอกข้อมูลให้ครบถ้วนเพื่อสร้างรายการใหม่' : 'อัปเดตข้อมูลรายการนี้'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isSubmitting && setIsModalOpen(false)}
                disabled={isSubmitting}
                aria-label="ปิดหน้าต่าง"
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  color: '#64748b',
                  padding: 0,
                  fontSize: '16px',
                  lineHeight: 1,
                  cursor: isSubmitting ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>

            <form
              onSubmit={handleSave}
              style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}
            >
              <div className="modal-body" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
                {editType !== 'dorms' && (
                  <div className="form-group">
                    <label className="form-label">
                      ชื่อ{editType === 'owners' ? 'เจ้าของหอพัก' : 'เครื่องซักผ้า'} <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      className="form-input"
                      placeholder={editType === 'owners' ? 'เช่น สมชาย ใจดี' : 'เช่น เครื่องที่ 1'}
                      value={formData.name || ''}
                      onChange={e => setFormData({ ...formData, name: e.target.value })}
                    />
                  </div>
                )}

                {editType === 'owners' && (
                  <>
                    {modalMode === 'add' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                        <div>
                          <label className="form-label">
                            อีเมล (ใช้เข้าสู่ระบบ) <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="email"
                            required
                            className="form-input"
                            placeholder="owner@example.com"
                            value={formData.email || ''}
                            onChange={e => setFormData({ ...formData, email: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className="form-label">
                            รหัสผ่าน <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="password"
                            required
                            minLength={6}
                            className="form-input"
                            placeholder="อย่างน้อย 6 ตัวอักษร"
                            value={formData.password || ''}
                            onChange={e => setFormData({ ...formData, password: e.target.value })}
                          />
                        </div>
                      </div>
                    )}
                    <div className="form-group">
                      <label className="form-label">เบอร์โทรศัพท์</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="เช่น 081-234-5678"
                        value={formData.tel || ''}
                        onChange={e => setFormData({ ...formData, tel: e.target.value })}
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">ที่อยู่</label>
                      <textarea
                        className="form-input"
                        style={{ minHeight: '76px', resize: 'vertical' }}
                        placeholder="ที่อยู่สำหรับติดต่อ..."
                        value={formData.address || ''}
                        onChange={e => setFormData({ ...formData, address: e.target.value })}
                      />
                    </div>
                  </>
                )}

                {editType === 'dorms' && (
                  <div className="space-y-4">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                      <h3 className="text-[13px] font-bold text-slate-900 mb-3 flex items-center gap-2">
                        <i className="fa-solid fa-circle-info text-blue-600"></i>
                        ข้อมูลทั่วไปของหอพัก
                      </h3>
                      <div className="form-group">
                        <label className="form-label">
                          ชื่อหอพัก <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          className="form-input"
                          placeholder="เช่น หอพักสุขใจ"
                          value={formData.name || ''}
                          onChange={e => setFormData({ ...formData, name: e.target.value })}
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">ที่อยู่หอพัก</label>
                        <textarea
                          className="form-input"
                          style={{ minHeight: '76px', resize: 'vertical' }}
                          placeholder="บ้านเลขที่ ซอย ถนน ตำบล อำเภอ จังหวัด..."
                          value={formData.address || ''}
                          onChange={e => setFormData({ ...formData, address: e.target.value })}
                        />
                      </div>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                      <h3 className="text-[13px] font-bold text-slate-900 mb-3 flex items-center gap-2">
                        <i className="fa-solid fa-image text-blue-600"></i>
                        รูปภาพหน้าปกหอพัก
                      </h3>

                      <div
                        className="relative group cursor-pointer w-full h-[160px] rounded-xl overflow-hidden border border-slate-200 bg-white flex items-center justify-center"
                        onClick={() => dormFileInputRef.current?.click()}
                        title="คลิกเพื่อเลือกรูปภาพหอพักจากเครื่อง"
                      >
                        {formData.image ? (
                          <>
                            <img
                              src={formData.image}
                              alt="Preview"
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              onError={(e) => {
                                (e.target as HTMLImageElement).src = "https://placehold.co/600x400/f1f5f9/94a3b8?text=Image+Not+Found";
                              }}
                            />
                            <div className="absolute inset-0 bg-black/35 flex flex-col items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity">
                              <i className="fa-solid fa-camera text-lg" />
                              <span className="text-xs font-medium mt-1">เปลี่ยนรูปภาพ</span>
                            </div>
                          </>
                        ) : (
                          <div className="flex flex-col items-center gap-1.5 text-slate-400 text-xs">
                            <i className="fa-solid fa-cloud-arrow-up text-2xl text-slate-300"></i>
                            <span>คลิกเพื่อเลือกรูปภาพหน้าปกหอพัก</span>
                          </div>
                        )}
                      </div>

                      <input
                        ref={dormFileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleDormImageSelect}
                      />

                      <div className="flex items-center justify-center gap-3 mt-2.5">
                        <button
                          type="button"
                          onClick={() => dormFileInputRef.current?.click()}
                          className="text-xs text-blue-600 hover:text-blue-700 font-semibold cursor-pointer transition-colors"
                        >
                          <i className="fa-solid fa-cloud-arrow-up mr-1" />
                          เลือกรูปภาพจากเครื่อง
                        </button>
                        <span className="text-slate-300 text-xs">|</span>
                        <button
                          type="button"
                          onClick={() => setShowDormUrlInput(prev => !prev)}
                          className="text-xs text-slate-500 hover:text-slate-700 font-semibold cursor-pointer transition-colors"
                        >
                          <i className="fa-solid fa-link mr-1" />
                          {showDormUrlInput ? 'ซ่อนช่องใส่ลิงก์' : 'วางลิงก์รูปภาพ'}
                        </button>
                        {formData.image && (
                          <>
                            <span className="text-slate-300 text-xs">|</span>
                            <button
                              type="button"
                              onClick={() => {
                                setFormData(prev => ({ ...prev, image: '' }));
                                setDormImageError('');
                              }}
                              className="text-xs text-red-500 hover:text-red-600 font-semibold cursor-pointer transition-colors"
                            >
                              <i className="fa-solid fa-trash-can mr-1" />
                              ลบรูป
                            </button>
                          </>
                        )}
                      </div>

                      {showDormUrlInput && (
                        <div className="mt-2.5">
                          <input
                            type="text"
                            className="form-input"
                            style={{ fontSize: '13px', minHeight: '38px' }}
                            value={formData.image?.startsWith('data:image/') ? '' : (formData.image || '')}
                            onChange={e => {
                              setDormImageError('');
                              setFormData({ ...formData, image: e.target.value });
                            }}
                            placeholder="วางลิงก์รูปภาพ (เช่น https://example.com/dorm.jpg)"
                          />
                        </div>
                      )}

                      {dormImageError && (
                        <p className="text-xs font-semibold text-red-600 mt-2 mb-0">{dormImageError}</p>
                      )}
                    </div>

                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                      <h3 className="text-[13px] font-bold text-slate-900 mb-3 flex items-center gap-2">
                        <i className="fa-solid fa-location-dot text-blue-600"></i>
                        ตำแหน่งพิกัดและแผนที่
                      </h3>
                      <DormitoryMapPicker
                        key={`${modalMode}-${editItem?.id || 'new'}`}
                        mapId="admin-dorm-map"
                        lat={formData.lat ? Number(formData.lat) : null}
                        lng={formData.lng ? Number(formData.lng) : null}
                        onChange={(nextLat, nextLng) =>
                          setFormData(prev => ({
                            ...prev,
                            lat: nextLat !== null && !Number.isNaN(nextLat) ? String(nextLat) : '',
                            lng: nextLng !== null && !Number.isNaN(nextLng) ? String(nextLng) : ''
                          }))
                        }
                      />
                    </div>
                  </div>
                )}

                {editType === 'washers' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <AdminWasherSpecFields
                      spec={washerSpec}
                      onChange={setWasherSpec}
                      washerTypes={washerTypes}
                      washerBrands={washerBrands}
                    />
                    {modalMode === 'edit' && (
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">สถานะเครื่อง</label>
                        <select
                          className="form-input"
                          value={formData.status || '0'}
                          onChange={e => setFormData({ ...formData, status: e.target.value })}
                        >
                          <option value="0">0 - พร้อมใช้งาน (ว่าง)</option>
                          <option value="1">1 - กำลังทำงาน (ไม่ว่าง)</option>
                          <option value="2">2 - ปิดปรับปรุง</option>
                        </select>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div
                className="modal-footer"
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '14px 24px',
                  marginTop: 0,
                  borderTop: '1px solid #f1f5f9',
                  backgroundColor: '#f8fafc',
                  flexShrink: 0
                }}
              >
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={isSubmitting}
                  style={{
                    backgroundColor: '#ffffff',
                    color: '#475569',
                    border: '1px solid #cbd5e1',
                    padding: '10px 18px',
                    borderRadius: '10px',
                    fontSize: '14px',
                    fontWeight: 700,
                    cursor: isSubmitting ? 'not-allowed' : 'pointer',
                    opacity: isSubmitting ? 0.6 : 1
                  }}
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    backgroundColor: '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    padding: '10px 20px',
                    borderRadius: '10px',
                    fontSize: '14px',
                    fontWeight: 700,
                    cursor: isSubmitting ? 'not-allowed' : 'pointer',
                    opacity: isSubmitting ? 0.6 : 1
                  }}
                >
                  {isSubmitting ? (
                    <>
                      <LoadingSpinner size="sm" light />
                      <span>กำลังบันทึก...</span>
                    </>
                  ) : (
                    modalMode === 'add' ? 'เพิ่มข้อมูล' : 'บันทึกการแก้ไข'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

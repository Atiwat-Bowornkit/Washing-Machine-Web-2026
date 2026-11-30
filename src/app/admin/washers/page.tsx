'use client';

import React, { useState, useEffect } from 'react';
import '@/components/styles/report.css';
import { collection, onSnapshot, doc, setDoc, deleteDoc, getDocs, updateDoc, serverTimestamp, query, where } from 'firebase/firestore'; 
import { db } from '@/lib/firebase';
import { WasherData, DormitoryData, WasherTypeData, WasherBrandData, parseWasherStatus, formatWasherStatusLabel, READY, BUSY, MAINTENANCE, washerStatusOf } from '@/types/database';
import { fetchWasherTypesMap, fetchWasherBrandsMap } from '@/lib/dormitoryUtils';

export default function ManageWashersAdminPage() {
  const [washers, setWashers] = useState<WasherData[]>([]);
  const [dorms, setDorms] = useState<DormitoryData[]>([]);
  const [washerTypes, setWasherTypes] = useState<Map<string, WasherTypeData>>(new Map());
  const [washerBrands, setWasherBrands] = useState<Map<string, WasherBrandData>>(new Map());
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingWasher, setEditingWasher] = useState<WasherData | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    Washer_name: '',
    Washer_number: '',
    Washer_duration: '45',
    Washer_location: 'ชั้น 1',
    Washer_Type_ID: '',
    Washer_Brand_ID: '',
    Washer_price: '30',
    Dormitory_ID: '',
    Washer_status: '0'
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    // Listen to Washers
    const unsubscribeWashers = onSnapshot(collection(db, 'WASHER'), (snapshot) => {
      const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as WasherData));
      setWashers(list);
      setLoading(false);
    });

    // Fetch Dorms, washer types & brands
    const fetchAuxData = async () => {
      const snap = await getDocs(collection(db, 'DORMITORY'));
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() } as DormitoryData));
      setDorms(list);

      const [typesMap, brandsMap] = await Promise.all([
        fetchWasherTypesMap(),
        fetchWasherBrandsMap()
      ]);
      setWasherTypes(typesMap);
      setWasherBrands(brandsMap);
    };

    fetchAuxData();

    return () => unsubscribeWashers();
  }, []);

  const openAddModal = () => {
    setEditingWasher(null);
    const firstType = Array.from(washerTypes.values())[0];
    const firstBrand = Array.from(washerBrands.values())[0];
    setFormData({
      Washer_name: '',
      Washer_number: '',
      Washer_duration: '45',
      Washer_location: 'ชั้น 1',
      Washer_Type_ID: firstType?.id || '',
      Washer_Brand_ID: firstBrand?.id || '',
      Washer_price: firstType?.Default_price?.toString() || '30',
      Dormitory_ID: dorms[0]?.id || '',
      Washer_status: '0'
    });
    setIsModalOpen(true);
  };

  const openEditModal = (washer: WasherData) => {
    setEditingWasher(washer);
    const typeId = washer.Washer_Type_ID || washer.Washer_type_ID || '';
    const brandId = washer.Washer_Brand_ID || '';
    const typeInfo = washerTypes.get(typeId);
    setFormData({
      Washer_name: washer.Washer_name || '',
      Washer_number: washer.Washer_number || '',
      Washer_duration: washer.Washer_duration ? washer.Washer_duration.toString() : '45',
      Washer_location: washer.Washer_location || 'ชั้น 1',
      Washer_Type_ID: typeId,
      Washer_Brand_ID: brandId,
      Washer_price: washer.Washer_price?.toString() || typeInfo?.Default_price?.toString() || '30',
      Dormitory_ID: washer.Dormitory_ID || '',
      Washer_status: washerStatusOf(washer.Washer_status).toString()
    });
    setIsModalOpen(true);
  };

  const handleSaveWasher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.Dormitory_ID) {
      alert('กรุณาเลือกหอพัก');
      return;
    }
    setIsSubmitting(true);

    try {
      if (editingWasher) {
        // Update
        const washerRef = doc(db, "WASHER", editingWasher.id);
        const currentStatus = washerStatusOf(editingWasher.Washer_status);
        const targetStatus = Number(formData.Washer_status);

        if (targetStatus !== currentStatus && currentStatus === BUSY) {
          alert('ห้ามเปลี่ยนสถานะเครื่องตอนกำลังซัก');
          setIsSubmitting(false);
          return;
        }

        const updatePayload: Record<string, any> = {
          Washer_name: formData.Washer_name.trim(),
          Washer_number: formData.Washer_number.trim() || '01',
          Washer_price: Number(formData.Washer_price),
          Washer_duration: Number(formData.Washer_duration || 45),
          Washer_location: formData.Washer_location.trim() || 'ชั้น 1',
          Dormitory_ID: formData.Dormitory_ID,
          updated_at: serverTimestamp()
        };

        if (formData.Washer_Type_ID) updatePayload.Washer_Type_ID = formData.Washer_Type_ID;
        if (formData.Washer_Brand_ID) updatePayload.Washer_Brand_ID = formData.Washer_Brand_ID;
        if (targetStatus !== currentStatus) {
          updatePayload.Washer_status = targetStatus;
        }

        await updateDoc(washerRef, updatePayload);
        alert('อัปเดตข้อมูลเครื่องซักผ้าสำเร็จ');
      } else {
        // Create ตามแม่แบบ Firebase มาตรฐาน
        const ref = doc(collection(db, "WASHER"));
        const type = washerTypes.get(formData.Washer_Type_ID);
        await setDoc(ref, {
          Washer_ID: ref.id,
          Washer_name: formData.Washer_name.trim(),
          Washer_number: formData.Washer_number.trim() || '01',
          Washer_price: Number(formData.Washer_price ?? type?.Default_price ?? 30),
          Washer_duration: Number(formData.Washer_duration || 45),
          Washer_status: 0,
          Washer_command: 0,
          Washer_location: formData.Washer_location.trim() || 'ชั้น 1',
          Dormitory_ID: formData.Dormitory_ID,
          Washer_Type_ID: formData.Washer_Type_ID || null,
          Washer_Brand_ID: formData.Washer_Brand_ID || null,
          Queue_count: 0,
          Clothes_detected: false,
          created_at: serverTimestamp(),
          updated_at: serverTimestamp()
        });

        // อัปเดต DORMITORY.Washer_count = จำนวนเครื่องที่ไม่ใช่ปิดปรับปรุง
        const dormWashersSnap = await getDocs(query(collection(db, 'WASHER'), where('Dormitory_ID', '==', formData.Dormitory_ID)));
        const activeCount = dormWashersSnap.docs.filter(d => washerStatusOf(d.data().Washer_status) !== MAINTENANCE).length;
        await updateDoc(doc(db, 'DORMITORY', formData.Dormitory_ID), {
          Washer_count: activeCount,
          updated_at: serverTimestamp()
        });

        alert('เพิ่มเครื่องซักผ้าสำเร็จ');
      }
      setIsModalOpen(false);
      setEditingWasher(null);
    } catch (error) {
      console.error("Error saving washer:", error);
      alert('เกิดข้อผิดพลาดในการบันทึกข้อมูล');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteWasher = async (washer: WasherData) => {
    // ป้องกันการลบเครื่อง ESP32 จริง
    if (washer.id === '9RQXPbPJWmp9GGpsFQUw' || washer.Washer_ID === '9RQXPbPJWmp9GGpsFQUw') {
      alert('เครื่องนี้ผูกกับบอร์ด ESP32 จริง (9RQXPbPJWmp9GGpsFQUw) ห้ามลบเด็ดขาด');
      return;
    }
    if (washerStatusOf(washer.Washer_status) === BUSY) {
      alert('เครื่องกำลังทำงาน (ซักผ้าอยู่) ห้ามลบเครื่องซักผ้าขณะกำลังซัก');
      return;
    }

    if (window.confirm(`คุณต้องการลบเครื่องซักผ้า ${washer.Washer_name} ใช่หรือไม่?`)) {
      try {
        await deleteDoc(doc(db, 'WASHER', washer.id));
        alert('ลบข้อมูลสำเร็จ');
      } catch (error) {
        console.error("Error deleting washer:", error);
        alert('เกิดข้อผิดพลาดในการลบข้อมูล');
      }
    }
  };

  const getDormName = (dormId: string) => {
    const dorm = dorms.find(d => d.id === dormId);
    return dorm ? dorm.Dormitory_name : 'ไม่พบข้อมูลหอพัก';
  };

  return (
    <div className="report-container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
        <h1 className="report-title" style={{ margin: 0 }}>จัดการเครื่องซักผ้า (Washers)</h1>
        <button 
          onClick={openAddModal}
          style={{ 
            backgroundColor: '#3b82f6', color: 'white', border: 'none', 
            padding: '10px 20px', borderRadius: '12px', fontWeight: '700', cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: '8px'
          }}
        >
          <i className="fa-solid fa-plus"></i> เพิ่มเครื่องซักผ้าใหม่
        </button>
      </div>

      <div className="table-wrapper">
        <table className="report-table">
          <thead className="report-thead">
            <tr>
              <th className="report-th">ลำดับ</th>
              <th className="report-th">ชื่อเครื่อง</th>
              <th className="report-th">ประเภท</th>
              <th className="report-th">ราคา</th>
              <th className="report-th">หอพัก</th>
              <th className="report-th">สถานะ</th>
              <th className="report-th" style={{ textAlign: 'center' }}>จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: '40px' }}>กำลังโหลด...</td></tr>
            ) : washers.length === 0 ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: '40px' }}>ยังไม่มีข้อมูลเครื่องซักผ้า</td></tr>
            ) : (
              washers.map((washer, index) => {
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
                    <td className="report-td">{index + 1}</td>
                    <td className="report-td" style={{ fontWeight: 'bold' }}>{washer.Washer_name}</td>
                    <td className="report-td">{typeDisplayName}</td>
                    <td className="report-td">฿ {displayPrice}</td>
                    <td className="report-td">{getDormName(washer.Dormitory_ID)}</td>
                    <td className="report-td">
                      <span className={`status-pill ${statusKey}`} style={{ fontSize: '11px', padding: '2px 8px' }}>
                        {formatWasherStatusLabel(washer.Washer_status)}
                      </span>
                    </td>
                    <td className="report-td" style={{ textAlign: 'center', display: 'flex', justifyContent: 'center', gap: '8px' }}>
                      <button 
                        onClick={() => openEditModal(washer)}
                        className="action-icon-btn btn-primary-outline"
                        style={{ color: '#3b82f6', border: '1px solid #3b82f6', padding: '4px 8px', borderRadius: '6px', background: 'none', cursor: 'pointer' }}
                      >
                        <i className="fa-solid fa-pen-to-square"></i>
                      </button>
                      <button 
                        onClick={() => handleDeleteWasher(washer)}
                        className="action-icon-btn btn-danger-outline"
                        style={{ color: '#ef4444', border: '1px solid #ef4444', padding: '4px 8px', borderRadius: '6px', background: 'none', cursor: 'pointer' }}
                      >
                        <i className="fa-solid fa-trash"></i>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <div className="modal-overlay" onClick={() => { setIsModalOpen(false); setEditingWasher(null); }}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h2>{editingWasher ? 'แก้ไขข้อมูลเครื่องซักผ้า' : 'เพิ่มเครื่องซักผ้าใหม่'}</h2>
              <button className="close-btn" onClick={() => { setIsModalOpen(false); setEditingWasher(null); }}>×</button>
            </div>
            
            <form onSubmit={handleSaveWasher}>
              <div className="modal-body">
                <div style={{ display: 'flex', gap: '12px' }}>
                  <div className="form-group" style={{ flex: 2 }}>
                    <label className="form-label">ชื่อเครื่องซักผ้า</label>
                    <input 
                      type="text" required className="form-input"
                      value={formData.Washer_name} onChange={e => setFormData({...formData, Washer_name: e.target.value})}
                      placeholder="เช่น เครื่องที่ 1"
                    />
                  </div>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">รหัสเครื่องบน QR</label>
                    <input 
                      type="text" required className="form-input"
                      value={formData.Washer_number} onChange={e => setFormData({...formData, Washer_number: e.target.value})}
                      placeholder="เช่น 01"
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '12px' }}>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">เวลาซัก (นาที)</label>
                    <input 
                      type="number" step="any" required className="form-input"
                      value={formData.Washer_duration} onChange={e => setFormData({...formData, Washer_duration: e.target.value})}
                      placeholder="45"
                    />
                  </div>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">ตำแหน่งในหอพัก</label>
                    <input 
                      type="text" className="form-input"
                      value={formData.Washer_location} onChange={e => setFormData({...formData, Washer_location: e.target.value})}
                      placeholder="เช่น ชั้น 1 โซน A"
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">ติดตั้งที่หอพัก</label>
                  <select 
                    required className="form-input"
                    value={formData.Dormitory_ID} onChange={e => setFormData({...formData, Dormitory_ID: e.target.value})}
                  >
                    <option value="">-- เลือกหอพัก --</option>
                    {dorms.map(dorm => (
                      <option key={dorm.id} value={dorm.id}>{dorm.Dormitory_name}</option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'flex', gap: '12px' }}>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">ประเภทเครื่องซักผ้า</label>
                    <select 
                      className="form-input"
                      value={formData.Washer_Type_ID} 
                      onChange={e => {
                        const selectedId = e.target.value;
                        const typeObj = washerTypes.get(selectedId);
                        setFormData({
                          ...formData, 
                          Washer_Type_ID: selectedId,
                          Washer_price: typeObj ? typeObj.Default_price.toString() : formData.Washer_price
                        });
                      }}
                    >
                      <option value="">-- เลือกประเภท --</option>
                      {Array.from(washerTypes.values()).map(t => (
                        <option key={t.id} value={t.id}>
                          {t.Type_name} ({t.Capacity_kg} กก.) - เริ่มต้น ฿{t.Default_price}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">แบรนด์เครื่องซักผ้า</label>
                    <select 
                      className="form-input"
                      value={formData.Washer_Brand_ID} 
                      onChange={e => setFormData({ ...formData, Washer_Brand_ID: e.target.value })}
                    >
                      <option value="">-- เลือกแบรนด์ --</option>
                      {Array.from(washerBrands.values()).map(b => (
                        <option key={b.id} value={b.id}>
                          {b.Brand_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">ราคา (บาท)</label>
                    <input 
                      type="number" required className="form-input"
                      value={formData.Washer_price} onChange={e => setFormData({...formData, Washer_price: e.target.value})}
                    />
                  </div>
                </div>
                {editingWasher && (
                  <div className="form-group">
                    <label className="form-label">สถานะเครื่อง</label>
                    <select 
                      className="form-input"
                      value={formData.Washer_status} onChange={e => setFormData({...formData, Washer_status: e.target.value})}
                    >
                      <option value="0">0 - พร้อมใช้งาน (ว่าง)</option>
                      <option value="1">1 - กำลังทำงาน (ไม่ว่าง)</option>
                      <option value="2">2 - ปิดปรับปรุง</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="modal-footer" style={{ marginTop: '24px', display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: '12px' }}>
                <button type="button" className="delete-btn-text" onClick={() => { setIsModalOpen(false); setEditingWasher(null); }}>ยกเลิก</button>
                <button 
                  type="submit" disabled={isSubmitting}
                  style={{ backgroundColor: '#3b82f6', color: 'white', border: 'none', padding: '10px 24px', borderRadius: '10px', fontWeight: '700', cursor: 'pointer' }}
                >
                  {isSubmitting ? 'กำลังบันทึก...' : (editingWasher ? 'บันทึกการแก้ไข' : 'บันทึกเครื่องซักผ้า')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

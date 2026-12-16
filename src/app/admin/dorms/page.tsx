'use client';

import React, { useState, useEffect } from 'react';
import '@/components/styles/report.css';
import { collection, onSnapshot, doc, getDocs, query, where, writeBatch, serverTimestamp } from 'firebase/firestore'; 
import { db } from '@/lib/firebase';
import { DormitoryData, OwnerData, OwnerShipData } from '@/types/database';

export default function ManageDormsPage() {
  const [dorms, setDorms] = useState<DormitoryData[]>([]);
  const [owners, setOwners] = useState<OwnerData[]>([]);
  const [ownerships, setOwnerships] = useState<OwnerShipData[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDorm, setEditingDorm] = useState<DormitoryData | null>(null);
  const [originalOwnerId, setOriginalOwnerId] = useState<string>('');
  
  // Form State
  const [formData, setFormData] = useState({
    Dormitory_name: '',
    Dormitory_address: '',
    Owner_ID: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    // Listen to Dorms
    const unsubscribeDorms = onSnapshot(collection(db, 'DORMITORY'), (snapshot) => {
      const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as DormitoryData));
      setDorms(list);
      setLoading(false);
    });

    // Listen to OWNER_SHIP เพื่อแสดงเจ้าของหอพักจริงตามโครงสร้างฐานข้อมูลใหม่
    const unsubscribeOwnerships = onSnapshot(collection(db, 'OWNER_SHIP'), (snapshot) => {
      const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as OwnerShipData));
      setOwnerships(list);
    });

    // Fetch Owners for dropdown
    const fetchOwners = async () => {
      const snap = await getDocs(collection(db, 'OWNER'));
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() } as OwnerData));
      setOwners(list);
    };

    fetchOwners();

    return () => {
      unsubscribeDorms();
      unsubscribeOwnerships();
    };
  }, []);

  const getDormOwnerIds = (dorm: DormitoryData): string[] => {
    const ids = ownerships
      .filter(os => os.Dormitory_ID === dorm.id && os.Owner_ID)
      .map(os => os.Owner_ID);
    if (ids.length > 0) return Array.from(new Set(ids));
    return dorm.Owner_ID ? [dorm.Owner_ID] : [];
  };

  const openEditModal = (dorm: DormitoryData) => {
    const primaryOwnerId = getDormOwnerIds(dorm)[0] || '';
    setEditingDorm(dorm);
    setOriginalOwnerId(primaryOwnerId);
    setFormData({
      Dormitory_name: dorm.Dormitory_name || '',
      Dormitory_address: dorm.Dormitory_address || '',
      Owner_ID: primaryOwnerId
    });
    setIsModalOpen(true);
  };

  const handleSaveDorm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.Owner_ID) {
      alert('กรุณาเลือกเจ้าของหอพัก');
      return;
    }
    setIsSubmitting(true);

    try {
      if (editingDorm) {
        // Update DORMITORY และ OWNER_SHIP ใน Batch เดียวกัน ไม่เขียน Owner_ID ลง DORMITORY
        const batch = writeBatch(db);
        const dormRef = doc(db, "DORMITORY", editingDorm.id);
        batch.update(dormRef, {
          Dormitory_name: formData.Dormitory_name.trim(),
          Dormitory_address: formData.Dormitory_address.trim(),
          updated_at: serverTimestamp()
        });

        // อัปเดตเฉพาะเอกสาร OWNER_SHIP ของเจ้าของที่เปลี่ยน (ห้ามลบ OWNER_SHIP ทั้งหมดของหอเพื่อกันเจ้าของร่วมหาย)
        if (originalOwnerId && originalOwnerId !== formData.Owner_ID) {
          const oldOwnershipDocs = ownerships.filter(
            os => os.Dormitory_ID === editingDorm.id && os.Owner_ID === originalOwnerId
          );
          oldOwnershipDocs.forEach(os => batch.delete(doc(db, "OWNER_SHIP", os.id)));
        }

        const ownershipId = `${formData.Owner_ID}_${editingDorm.id}`;
        const existingTarget = ownerships.find(
          os => os.Dormitory_ID === editingDorm.id && os.Owner_ID === formData.Owner_ID
        );
        if (!existingTarget || existingTarget.id !== ownershipId) {
          if (existingTarget && existingTarget.id !== ownershipId) {
            batch.delete(doc(db, "OWNER_SHIP", existingTarget.id));
          }
          const newOwnershipRef = doc(db, "OWNER_SHIP", ownershipId);
          batch.set(newOwnershipRef, {
            Ownership_ID: ownershipId,
            Owner_ID: formData.Owner_ID,
            Dormitory_ID: editingDorm.id,
            share_percentage: 100,
            role: 'owner',
            created_at: serverTimestamp(),
            updated_at: serverTimestamp()
          });
        }

        await batch.commit();
        alert('อัปเดตข้อมูลหอพักสำเร็จ');
      } else {
        // Create DORMITORY + OWNER_SHIP ใน writeBatch เดียวกัน
        const batch = writeBatch(db);
        const dormDocRef = doc(collection(db, "DORMITORY"));

        batch.set(dormDocRef, {
          Dormitory_ID: dormDocRef.id,
          Dormitory_name: formData.Dormitory_name.trim(),
          Dormitory_address: formData.Dormitory_address.trim(),
          created_at: serverTimestamp(),
          updated_at: serverTimestamp()
        });

        const ownershipId = `${formData.Owner_ID}_${dormDocRef.id}`;
        const ownershipRef = doc(db, "OWNER_SHIP", ownershipId);
        batch.set(ownershipRef, {
          Ownership_ID: ownershipId,
          Owner_ID: formData.Owner_ID,
          Dormitory_ID: dormDocRef.id,
          share_percentage: 100,
          role: 'owner',
          created_at: serverTimestamp(),
          updated_at: serverTimestamp()
        });

        await batch.commit();
        alert('เพิ่มหอพักสำเร็จ');
      }
      setIsModalOpen(false);
      setEditingDorm(null);
      setOriginalOwnerId('');
      setFormData({ Dormitory_name: '', Dormitory_address: '', Owner_ID: '' });
    } catch (error) {
      console.error("Error saving dorm:", error);
      alert('เกิดข้อผิดพลาดในการบันทึกข้อมูล');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteDorm = async (dorm: DormitoryData) => {
    // ตรวจสอบว่ายังมีเครื่องซักผ้าอยู่ในหอพักหรือไม่
    try {
      const washersSnap = await getDocs(query(collection(db, 'WASHER'), where('Dormitory_ID', '==', dorm.id)));
      if (!washersSnap.empty) {
        alert(`ไม่สามารถลบหอพักได้ เนื่องจากยังมีเครื่องซักผ้าอยู่ในหอพักนี้ (${washersSnap.size} เครื่อง) กรุณาย้ายหรือลบเครื่องก่อน`);
        return;
      }
    } catch (checkErr) {
      console.error("Error checking dorm washers:", checkErr);
      alert('ไม่สามารถตรวจสอบเครื่องซักผ้าในหอพักได้ กรุณาลองใหม่อีกครั้ง (ยกเลิกการลบเพื่อความปลอดภัย)');
      return;
    }

    if (window.confirm(`คุณต้องการลบหอพัก ${dorm.Dormitory_name} ใช่หรือไม่?`)) {
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'DORMITORY', dorm.id));

        // ลบ OWNER_SHIP ของหอนั้นด้วย
        const ownershipSnap = await getDocs(query(collection(db, 'OWNER_SHIP'), where('Dormitory_ID', '==', dorm.id)));
        ownershipSnap.forEach(d => batch.delete(d.ref));

        await batch.commit();
        alert('ลบข้อมูลสำเร็จ');
      } catch (error) {
        console.error("Error deleting dorm:", error);
        alert('เกิดข้อผิดพลาดในการลบข้อมูล');
      }
    }
  };

  const getDormOwnerDisplay = (dorm: DormitoryData) => {
    const ownerIds = getDormOwnerIds(dorm);
    if (ownerIds.length === 0) return 'ไม่พบข้อมูลเจ้าของ';
    const names = ownerIds
      .map(id => owners.find(o => o.id === id)?.Owner_name)
      .filter(Boolean);
    return names.length > 0 ? names.join(', ') : 'ไม่พบข้อมูลเจ้าของ';
  };

  return (
    <div className="report-container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
        <h1 className="report-title" style={{ margin: 0 }}>จัดการหอพัก (Dormitories)</h1>
        <button 
          onClick={() => {
            setEditingDorm(null);
            setOriginalOwnerId('');
            setFormData({ Dormitory_name: '', Dormitory_address: '', Owner_ID: '' });
            setIsModalOpen(true);
          }}
          style={{ 
            backgroundColor: '#3b82f6', color: 'white', border: 'none', 
            padding: '10px 20px', borderRadius: '12px', fontWeight: '700', cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: '8px'
          }}
        >
          <i className="fa-solid fa-plus"></i> เพิ่มหอพักใหม่
        </button>
      </div>

      <div className="table-wrapper">
        <table className="report-table">
          <thead className="report-thead">
            <tr>
              <th className="report-th">ลำดับ</th>
              <th className="report-th">ชื่อหอพัก</th>
              <th className="report-th">ที่อยู่</th>
              <th className="report-th">เจ้าของที่ดูแล</th>
              <th className="report-th" style={{ textAlign: 'center' }}>จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '40px' }}>กำลังโหลด...</td></tr>
            ) : dorms.length === 0 ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '40px' }}>ยังไม่มีข้อมูลหอพัก</td></tr>
            ) : (
              dorms.map((dorm, index) => (
                <tr key={dorm.id} className="report-tr">
                  <td className="report-td">{index + 1}</td>
                  <td className="report-td" style={{ fontWeight: 'bold' }}>{dorm.Dormitory_name}</td>
                  <td className="report-td">{dorm.Dormitory_address || '-'}</td>
                  <td className="report-td">
                    <span style={{ backgroundColor: '#f1f5f9', padding: '4px 8px', borderRadius: '6px', fontSize: '13px' }}>
                      {getDormOwnerDisplay(dorm)}
                    </span>
                  </td>
                  <td className="report-td" style={{ textAlign: 'center', display: 'flex', justifyContent: 'center', gap: '8px' }}>
                    <button 
                      onClick={() => openEditModal(dorm)}
                      className="action-icon-btn btn-primary-outline"
                      style={{ color: '#3b82f6', border: '1px solid #3b82f6', padding: '4px 8px', borderRadius: '6px', background: 'none', cursor: 'pointer' }}
                    >
                      <i className="fa-solid fa-pen-to-square"></i>
                    </button>
                    <button 
                      onClick={() => handleDeleteDorm(dorm)}
                      className="action-icon-btn btn-danger-outline"
                      style={{ color: '#ef4444', border: '1px solid #ef4444', padding: '4px 8px', borderRadius: '6px', background: 'none', cursor: 'pointer' }}
                    >
                      <i className="fa-solid fa-trash"></i>
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <div className="modal-overlay" onClick={() => { setIsModalOpen(false); setEditingDorm(null); }}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h2>{editingDorm ? 'แก้ไขข้อมูลหอพัก' : 'เพิ่มหอพักใหม่'}</h2>
              <button className="close-btn" onClick={() => { setIsModalOpen(false); setEditingDorm(null); }}>×</button>
            </div>
            
            <form onSubmit={handleSaveDorm}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">ชื่อหอพัก</label>
                  <input 
                    type="text" required className="form-input"
                    value={formData.Dormitory_name} onChange={e => setFormData({...formData, Dormitory_name: e.target.value})}
                    placeholder="เช่น หอพักสตรีวิไล"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">เจ้าของที่ดูแล</label>
                  <select 
                    required className="form-input"
                    value={formData.Owner_ID} onChange={e => setFormData({...formData, Owner_ID: e.target.value})}
                  >
                    <option value="">-- เลือกเจ้าของหอพัก --</option>
                    {owners.map(owner => (
                      <option key={owner.id} value={owner.id}>{owner.Owner_name} ({owner.Owner_email})</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">ที่อยู่หอพัก</label>
                  <textarea 
                    className="form-input" style={{ minHeight: '100px' }}
                    value={formData.Dormitory_address} onChange={e => setFormData({...formData, Dormitory_address: e.target.value})}
                    placeholder="กรอกที่อยู่หอพักโดยละเอียด"
                  />
                </div>
              </div>

              <div className="modal-footer" style={{ marginTop: '24px', display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: '12px' }}>
                <button type="button" className="delete-btn-text" onClick={() => { setIsModalOpen(false); setEditingDorm(null); }}>ยกเลิก</button>
                <button 
                  type="submit" disabled={isSubmitting}
                  style={{ backgroundColor: '#3b82f6', color: 'white', border: 'none', padding: '10px 24px', borderRadius: '10px', fontWeight: '700', cursor: 'pointer' }}
                >
                  {isSubmitting ? 'กำลังบันทึก...' : (editingDorm ? 'บันทึกการแก้ไข' : 'บันทึกหอพัก')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

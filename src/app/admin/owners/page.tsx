'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import '@/components/styles/report.css';
import { collection, onSnapshot, doc, setDoc, query, updateDoc, deleteDoc, getDocs, where, serverTimestamp } from 'firebase/firestore'; 
import { db } from '@/lib/firebase';
import { adminCreateAccount } from '@/services/auth';
import { OwnerData } from '@/types/database';

export default function ManageOwnersPage() {
  const router = useRouter();
  const [owners, setOwners] = useState<OwnerData[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingOwner, setEditingOwner] = useState<OwnerData | null>(null);
  
  // Form State
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    password: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const q = query(collection(db, 'OWNER'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const ownersList = snapshot.docs.map(d => ({
        id: d.id,
        ...d.data()
      } as OwnerData));
      setOwners(ownersList);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const openEditModal = (owner: OwnerData) => {
    setEditingOwner(owner);
    setFormData({
      name: owner.Owner_name || '',
      email: owner.Owner_email || '',
      phone: owner.Owner_tel || '',
      address: owner.Owner_address || '',
      password: ''
    });
    setIsModalOpen(true);
  };

  const handleSaveOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      if (editingOwner) {
        // Update
        const ownerRef = doc(db, "OWNER", editingOwner.id);
        await updateDoc(ownerRef, {
          Owner_name: formData.name.trim(),
          Owner_tel: formData.phone.trim(),
          Owner_address: formData.address.trim(),
          updated_at: serverTimestamp()
        });
        alert('อัปเดตข้อมูลเจ้าของหอพักสำเร็จ');
      } else {
        // Create
        const user = await adminCreateAccount(formData.email.trim(), formData.password, formData.name.trim());
        await setDoc(doc(db, "OWNER", user.uid), {
          Owner_name: formData.name.trim(),
          Owner_email: formData.email.trim(),
          Owner_tel: formData.phone.trim(),
          Owner_address: formData.address.trim(),
          Owner_ID: user.uid,
          created_at: serverTimestamp(),
          updated_at: serverTimestamp()
        });
        alert('สร้างบัญชีเจ้าของหอพักสำเร็จ');
      }
      setIsModalOpen(false);
      setEditingOwner(null);
      setFormData({ name: '', email: '', phone: '', address: '', password: '' });
    } catch (err: unknown) {
      console.error("Error saving owner:", err);
      if (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === 'auth/email-already-in-use') {
        alert('เกิดข้อผิดพลาด: อีเมลนี้ถูกใช้งานไปแล้วในระบบ กรุณาใช้อีเมลอื่น หรือตรวจสอบในระบบว่าอีเมลนี้เคยลงทะเบียนไว้แล้ว');
      } else {
        alert('เกิดข้อผิดพลาด: ' + (err instanceof Error ? err.message : 'ไม่สามารถดำเนินการได้'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteOwner = async (owner: OwnerData) => {
    // ห้ามลบเจ้าของถ้ายังมีหอพักในความดูแล
    try {
      const ownerId = owner.id || owner.Owner_ID;
      const ownershipSnap = await getDocs(query(collection(db, 'OWNER_SHIP'), where('Owner_ID', '==', ownerId)));
      if (!ownershipSnap.empty) {
        alert(`ไม่สามารถลบเจ้าของหอพักได้ เนื่องจากยังมีหอพักในความดูแล (${ownershipSnap.size} หอพัก) กรุณาย้ายหรือลบหอพักก่อน`);
        return;
      }
    } catch (checkErr) {
      console.error("Error checking owner dorms:", checkErr);
      alert('ไม่สามารถตรวจสอบหอพักในความดูแลได้ กรุณาลองใหม่อีกครั้ง (ยกเลิกการลบเพื่อความปลอดภัย)');
      return;
    }

    if (window.confirm(`คุณต้องการลบเจ้าของหอพัก ${owner.Owner_name} ใช่หรือไม่?`)) {
      try {
        await deleteDoc(doc(db, 'OWNER', owner.id));
        alert('ลบข้อมูลสำเร็จ');
      } catch (error) {
        console.error("Error deleting owner:", error);
        alert('เกิดข้อผิดพลาดในการลบข้อมูล');
      }
    }
  };

  return (
    <div className="report-container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
        <h1 className="report-title" style={{ margin: 0 }}>จัดการเจ้าของหอพัก (Owners)</h1>
        <button 
          onClick={() => router.push('/admin/register')}
          style={{ 
            backgroundColor: '#3b82f6', color: 'white', border: 'none', 
            padding: '10px 20px', borderRadius: '12px', fontWeight: '700', cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: '8px'
          }}
        >
          <i className="fa-solid fa-user-plus"></i> เพิ่มเจ้าของใหม่
        </button>
      </div>

      <div className="table-wrapper">
        <table className="report-table">
          <thead className="report-thead">
            <tr>
              <th className="report-th">ลำดับ</th>
              <th className="report-th">ชื่อ-นามสกุล</th>
              <th className="report-th">อีเมล</th>
              <th className="report-th">เบอร์โทรศัพท์</th>
              <th className="report-th" style={{ textAlign: 'center' }}>จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '40px' }}>กำลังโหลด...</td></tr>
            ) : owners.length === 0 ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '40px' }}>ยังไม่มีข้อมูลเจ้าของหอพัก</td></tr>
            ) : (
              owners.map((owner, index) => (
                <tr key={owner.id} className="report-tr">
                  <td className="report-td">{index + 1}</td>
                  <td className="report-td" style={{ fontWeight: 'bold' }}>{owner.Owner_name}</td>
                  <td className="report-td">{owner.Owner_email}</td>
                  <td className="report-td">{owner.Owner_tel || owner.Owner_phone || '-'}</td>
                  <td className="report-td" style={{ textAlign: 'center', display: 'flex', justifyContent: 'center', gap: '8px' }}>
                    <button 
                      onClick={() => openEditModal(owner)}
                      className="action-icon-btn btn-primary-outline"
                      style={{ color: '#3b82f6', border: '1px solid #3b82f6', padding: '4px 8px', borderRadius: '6px', background: 'none', cursor: 'pointer' }}
                    >
                      <i className="fa-solid fa-pen-to-square"></i>
                    </button>
                    <button 
                      onClick={() => handleDeleteOwner(owner)}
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
        <div className="modal-overlay" onClick={() => { setIsModalOpen(false); setEditingOwner(null); }}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h2>{editingOwner ? 'แก้ไขข้อมูลเจ้าของหอพัก' : 'เพิ่มเจ้าของหอพักใหม่'}</h2>
              <button className="close-btn" onClick={() => { setIsModalOpen(false); setEditingOwner(null); }}>×</button>
            </div>
            
            <form onSubmit={handleSaveOwner}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">ชื่อ-นามสกุล</label>
                  <input 
                    type="text" required className="form-input"
                    value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})}
                    placeholder="กรอกชื่อ-นามสกุล"
                  />
                </div>
                {!editingOwner && (
                  <>
                    <div className="form-group">
                      <label className="form-label">อีเมล (ใช้เข้าสู่ระบบ)</label>
                      <input 
                        type="email" required className="form-input"
                        value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})}
                        placeholder="example@mail.com"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">รหัสผ่าน (6 ตัวขึ้นไป)</label>
                      <input 
                        type="password" required minLength={6} className="form-input"
                        value={formData.password} onChange={e => setFormData({...formData, password: e.target.value})}
                        placeholder="••••••••"
                      />
                    </div>
                  </>
                )}
                <div className="form-group">
                  <label className="form-label">เบอร์โทรศัพท์</label>
                  <input 
                    type="text" className="form-input"
                    value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})}
                    placeholder="08X-XXX-XXXX"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">ที่อยู่</label>
                  <textarea 
                    className="form-input" style={{ minHeight: '100px' }}
                    value={formData.address} onChange={e => setFormData({...formData, address: e.target.value})}
                    placeholder="กรอกที่อยู่ที่ติดต่อได้"
                  />
                </div>
              </div>

              <div className="modal-footer" style={{ marginTop: '24px', display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: '12px' }}>
                <button type="button" className="delete-btn-text" onClick={() => { setIsModalOpen(false); setEditingOwner(null); }}>ยกเลิก</button>
                <button 
                  type="submit" disabled={isSubmitting}
                  style={{ backgroundColor: '#3b82f6', color: 'white', border: 'none', padding: '10px 24px', borderRadius: '10px', fontWeight: '700', cursor: 'pointer' }}
                >
                  {isSubmitting ? 'กำลังบันทึก...' : (editingOwner ? 'บันทึกการแก้ไข' : 'สร้างบัญชี')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import '@/components/styles/report.css';
import { collection, onSnapshot, doc, setDoc, query, deleteDoc, updateDoc, serverTimestamp } from 'firebase/firestore'; 
import { db } from '@/lib/firebase';
import { adminCreateAccount } from '@/services/auth';
import { useAuth } from '@/services/AuthContext';
import { AdminData } from '@/types/database';

export default function ManageAdminsPage() {
  const router = useRouter();
  const { adminData: currentAdmin } = useAuth();
  const [admins, setAdmins] = useState<AdminData[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<AdminData | null>(null);
  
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
    const q = query(collection(db, 'ADMIN'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const adminsList = snapshot.docs.map(d => ({
        id: d.id,
        ...d.data()
      } as AdminData));
      setAdmins(adminsList);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const openEditModal = (admin: AdminData) => {
    setEditingAdmin(admin);
    setFormData({
      name: admin.Admin_name || '',
      email: admin.Admin_email || '',
      phone: admin.Admin_tel || '',
      address: admin.Admin_address || '',
      password: '' // Don't show password
    });
    setIsModalOpen(true);
  };

  const handleCreateOrUpdateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      if (editingAdmin) {
        // Update existing admin
        const adminRef = doc(db, "ADMIN", editingAdmin.id);
        await updateDoc(adminRef, {
          Admin_name: formData.name.trim(),
          Admin_tel: formData.phone.trim(),
          Admin_address: formData.address.trim(),
          updated_at: serverTimestamp()
        });
        alert('อัปเดตข้อมูล Admin สำเร็จ');
      } else {
        // Create new admin
        const user = await adminCreateAccount(formData.email.trim(), formData.password, formData.name.trim());
        await setDoc(doc(db, "ADMIN", user.uid), {
          Admin_name: formData.name.trim(),
          Admin_email: formData.email.trim(),
          Admin_tel: formData.phone.trim(),
          Admin_address: formData.address.trim(),
          Admin_ID: user.uid,
          created_at: serverTimestamp(),
          updated_at: serverTimestamp()
        });
        alert('สร้างบัญชีผู้ดูแลระบบ (Admin) สำเร็จ');
      }
      setIsModalOpen(false);
      setEditingAdmin(null);
      setFormData({ name: '', email: '', phone: '', address: '', password: '' });
    } catch (err: unknown) {
      console.error("Error saving admin:", err);
      if (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === 'auth/email-already-in-use') {
        alert('เกิดข้อผิดพลาด: อีเมลนี้ถูกใช้งานไปแล้วในระบบ กรุณาใช้อีเมลอื่น หรือตรวจสอบในระบบว่าอีเมลนี้เคยลงทะเบียนไว้แล้ว');
      } else {
        alert('เกิดข้อผิดพลาด: ' + (err instanceof Error ? err.message : 'ไม่สามารถดำเนินการได้'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteAdmin = async (admin: AdminData) => {
    if (admin.id === currentAdmin?.id) {
      alert('คุณไม่สามารถลบบัญชีของตัวเองได้');
      return;
    }

    if (window.confirm(`คุณต้องการลบผู้ดูแลระบบ ${admin.Admin_name} ใช่หรือไม่? \n(คำเตือน: บัญชีผู้ใช้และข้อมูลทั้งหมดจะถูกลบออกอย่างถาวร)`)) {
      try {
        // 1. ลบจาก Firebase Auth ผ่าน API Route
        const response = await fetch('/api/admin/delete-user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uid: admin.id }),
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || 'ลบบัญชี Auth ไม่สำเร็จ');
        }

        // 2. ลบจาก Firestore
        await deleteDoc(doc(db, 'ADMIN', admin.id));
        
        alert('ลบข้อมูลและบัญชีผู้ดูแลระบบสำเร็จ');
      } catch (err: unknown) {
        console.error("Error deleting admin:", err);
        alert('เกิดข้อผิดพลาด: ' + (err instanceof Error ? err.message : 'ไม่สามารถดำเนินการได้'));
      }
    }
  };

  return (
    <div className="report-container">
      <div className="flex justify-between items-center mb-8">
        <h1 className="report-title m-0">จัดการผู้ดูแลระบบ (Admins)</h1>
        <button 
          onClick={() => router.push('/admin/admins/register')}
          className="bg-violet-500 hover:bg-violet-600 text-white border-none py-2.5 px-5 rounded-xl font-bold cursor-pointer flex items-center gap-2 transition-colors"
        >
          <i className="fa-solid fa-user-shield"></i> เพิ่ม Admin ใหม่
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
              <th className="report-th text-center">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} className="text-center p-10">กำลังโหลด...</td></tr>
            ) : admins.length === 0 ? (
              <tr><td colSpan={5} className="text-center p-10">ยังไม่มีข้อมูลผู้ดูแลระบบ</td></tr>
            ) : (
              admins.map((admin, index) => (
                <tr key={admin.id} className="report-tr">
                  <td className="report-td">{index + 1}</td>
                  <td className="report-td font-bold">
                    {admin.Admin_name} {admin.id === currentAdmin?.id && '(คุณ)'}
                  </td>
                  <td className="report-td">{admin.Admin_email}</td>
                  <td className="report-td">{admin.Admin_tel || '-'}</td>
                  <td className="report-td flex justify-center gap-2">
                    <button 
                      onClick={() => openEditModal(admin)}
                      className="action-icon-btn border border-blue-500 text-blue-500 hover:bg-blue-50 py-1 px-2 rounded-md bg-transparent cursor-pointer transition-colors"
                    >
                      <i className="fa-solid fa-pen-to-square"></i>
                    </button>
                    <button 
                      onClick={() => handleDeleteAdmin(admin)}
                      disabled={admin.id === currentAdmin?.id}
                      className={`action-icon-btn border py-1 px-2 rounded-md bg-transparent transition-colors ${
                        admin.id === currentAdmin?.id 
                        ? 'border-gray-300 text-gray-300 cursor-not-allowed' 
                        : 'border-red-500 text-red-500 hover:bg-red-50 cursor-pointer'
                      }`}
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
        <div className="modal-overlay" onClick={() => { setIsModalOpen(false); setEditingAdmin(null); }}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h2 style={{ color: '#8b5cf6' }}>{editingAdmin ? 'แก้ไขข้อมูลผู้ดูแลระบบ' : 'เพิ่มผู้ดูแลระบบใหม่'}</h2>
              <button className="close-btn" onClick={() => { setIsModalOpen(false); setEditingAdmin(null); }}>×</button>
            </div>
            
            <form onSubmit={handleCreateOrUpdateAdmin}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">ชื่อ-นามสกุล</label>
                  <input 
                    type="text" required className="form-input"
                    value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})}
                    placeholder="กรอกชื่อ-นามสกุล"
                  />
                </div>
                {!editingAdmin && (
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
                <button type="button" className="delete-btn-text" onClick={() => { setIsModalOpen(false); setEditingAdmin(null); }}>ยกเลิก</button>
                <button 
                  type="submit" disabled={isSubmitting}
                  style={{ backgroundColor: '#8b5cf6', color: 'white', border: 'none', padding: '10px 24px', borderRadius: '10px', fontWeight: '700', cursor: 'pointer' }}
                >
                  {isSubmitting ? 'กำลังบันทึก...' : (editingAdmin ? 'บันทึกการแก้ไข' : 'สร้างบัญชี Admin')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

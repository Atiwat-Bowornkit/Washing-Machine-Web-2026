'use client';

import React, { useState, useEffect } from 'react';
import '@/components/styles/report.css';
import { collection, onSnapshot, doc, setDoc, query, deleteDoc, updateDoc } from 'firebase/firestore'; 
import { db } from '@/lib/firebase';
import { adminCreateAccount } from '@/services/auth';
import { useAuth } from '@/services/AuthContext';

export default function ManageAdminsPage() {
  const { adminData: currentAdmin } = useAuth();
  const [admins, setAdmins] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<any | null>(null);
  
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
      const adminsList = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setAdmins(adminsList);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const openEditModal = (admin: any) => {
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
          Admin_name: formData.name,
          Admin_tel: formData.phone,
          Admin_address: formData.address
        });
        alert('อัปเดตข้อมูล Admin สำเร็จ');
      } else {
        // Create new admin
        const user = await adminCreateAccount(formData.email, formData.password, formData.name);
        await setDoc(doc(db, "ADMIN", user.uid), {
          Admin_name: formData.name,
          Admin_email: formData.email,
          Admin_tel: formData.phone,
          Admin_address: formData.address,
          Admin_ID: user.uid
        });
        alert('สร้างบัญชีผู้ดูแลระบบ (Admin) สำเร็จ');
      }
      setIsModalOpen(false);
      setEditingAdmin(null);
      setFormData({ name: '', email: '', phone: '', address: '', password: '' });
    } catch (error: any) {
      console.error("Error saving admin:", error);
      alert('เกิดข้อผิดพลาด: ' + (error.message || 'ไม่สามารถดำเนินการได้'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteAdmin = async (admin: any) => {
    if (admin.id === currentAdmin?.id) {
      alert('คุณไม่สามารถลบบัญชีของตัวเองได้');
      return;
    }

    if (window.confirm(`คุณต้องการลบผู้ดูแลระบบ ${admin.Admin_name} ใช่หรือไม่? \n(หมายเหตุ: การลบนี้จะลบเฉพาะข้อมูลในฐานข้อมูล ไม่ได้ลบบัญชีผู้ใช้ออกจากระบบ Auth)`)) {
      try {
        await deleteDoc(doc(db, 'ADMIN', admin.id));
        alert('ลบข้อมูลสำเร็จ');
      } catch (error) {
        console.error("Error deleting admin:", error);
        alert('เกิดข้อผิดพลาดในการลบข้อมูล');
      }
    }
  };

  return (
    <div className="report-container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
        <h1 className="report-title" style={{ margin: 0 }}>จัดการผู้ดูแลระบบ (Admins)</h1>
        <button 
          onClick={() => { setEditingAdmin(null); setIsModalOpen(true); setFormData({ name: '', email: '', phone: '', address: '', password: '' }); }}
          style={{ 
            backgroundColor: '#8b5cf6', color: 'white', border: 'none', 
            padding: '10px 20px', borderRadius: '12px', fontWeight: '700', cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: '8px'
          }}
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
              <th className="report-th" style={{ textAlign: 'center' }}>จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '40px' }}>กำลังโหลด...</td></tr>
            ) : admins.length === 0 ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '40px' }}>ยังไม่มีข้อมูลผู้ดูแลระบบ</td></tr>
            ) : (
              admins.map((admin, index) => (
                <tr key={admin.id} className="report-tr">
                  <td className="report-td">{index + 1}</td>
                  <td className="report-td" style={{ fontWeight: 'bold' }}>
                    {admin.Admin_name} {admin.id === currentAdmin?.id && '(คุณ)'}
                  </td>
                  <td className="report-td">{admin.Admin_email}</td>
                  <td className="report-td">{admin.Admin_tel || '-'}</td>
                  <td className="report-td" style={{ textAlign: 'center', display: 'flex', justifyContent: 'center', gap: '8px' }}>
                    <button 
                      onClick={() => openEditModal(admin)}
                      className="action-icon-btn btn-primary-outline"
                      style={{ color: '#3b82f6', border: '1px solid #3b82f6', padding: '4px 8px', borderRadius: '6px', background: 'none', cursor: 'pointer' }}
                    >
                      <i className="fa-solid fa-pen-to-square"></i>
                    </button>
                    <button 
                      onClick={() => handleDeleteAdmin(admin)}
                      disabled={admin.id === currentAdmin?.id}
                      className="action-icon-btn btn-danger-outline"
                      style={{ 
                        color: admin.id === currentAdmin?.id ? '#ccc' : '#ef4444', 
                        border: `1px solid ${admin.id === currentAdmin?.id ? '#ccc' : '#ef4444'}`, 
                        padding: '4px 8px', borderRadius: '6px', background: 'none', 
                        cursor: admin.id === currentAdmin?.id ? 'not-allowed' : 'pointer' 
                      }}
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

              <div className="modal-footer" style={{ marginTop: '24px', display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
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

'use client';

import React, { useState, useEffect } from 'react';
import '@/components/styles/dashboard.css';
import { collection, getDocs, query, limit, orderBy } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/services/AuthContext';

export default function AdminDashboardPage() {
  const { adminData } = useAuth();
  const [stats, setStats] = useState({
    totalOwners: 0,
    totalDorms: 0,
    totalWashers: 0
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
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
  }, []);

  return (
    <div className="dashboard-wrapper">
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-header">
            <span className="stat-title">เจ้าของหอพักทั้งหมด</span>
            <div className="stat-icon" style={{ backgroundColor: '#dbeafe', color: '#2563eb' }}>
              <i className="fa-solid fa-users"></i>
            </div>
          </div>
          <p className="stat-value">{stats.totalOwners}</p>
          <div className="stat-footer">
            <span>จำนวนบัญชี Owner ในระบบ</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-header">
            <span className="stat-title">หอพักทั้งหมด</span>
            <div className="stat-icon" style={{ backgroundColor: '#fef3c7', color: '#d97706' }}>
              <i className="fa-solid fa-building"></i>
            </div>
          </div>
          <p className="stat-value">{stats.totalDorms}</p>
          <div className="stat-footer">
            <span>จำนวนหอพักที่ลงทะเบียน</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-header">
            <span className="stat-title">เครื่องซักผ้าทั้งหมด</span>
            <div className="stat-icon" style={{ backgroundColor: '#dcfce7', color: '#16a34a' }}>
              <i className="fa-solid fa-soap"></i>
            </div>
          </div>
          <p className="stat-value">{stats.totalWashers}</p>
          <div className="stat-footer">
            <span>เครื่องซักผ้าทุกหอพักรวมกัน</span>
          </div>
        </div>
      </div>

      <div className="content-grid" style={{ gridTemplateColumns: '1fr' }}>
        <div className="chart-card-new" style={{ padding: '24px' }}>
          <h2 style={{ fontSize: '20px', fontWeight: '700', marginBottom: '16px' }}>ยินดีต้อนรับคุณ {adminData?.Admin_name}</h2>
          <p style={{ color: '#64748b' }}>
            คุณอยู่ในส่วนของผู้ดูแลระบบ (Admin) คุณสามารถจัดการข้อมูลพื้นฐานของระบบได้จากเมนูด้านซ้าย
          </p>
          <div style={{ marginTop: '32px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '20px' }}>
            <div style={{ padding: '20px', borderRadius: '16px', border: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
              <h3 style={{ fontWeight: '700', marginBottom: '8px' }}>จัดการเจ้าของหอพัก</h3>
              <p style={{ fontSize: '14px', color: '#64748b', marginBottom: '16px' }}>เพิ่ม ลบ หรือแก้ไขข้อมูลบัญชีผู้ใช้ระดับ Owner</p>
              <a href="/admin/owners" style={{ color: '#3b82f6', fontWeight: '600', textDecoration: 'none' }}>ไปที่หน้าจัดการ &rarr;</a>
            </div>
            <div style={{ padding: '20px', borderRadius: '16px', border: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
              <h3 style={{ fontWeight: '700', marginBottom: '8px' }}>จัดการหอพัก</h3>
              <p style={{ fontSize: '14px', color: '#64748b', marginBottom: '16px' }}>เพิ่มหอพักใหม่และกำหนดเจ้าของที่ดูแล</p>
              <a href="/admin/dorms" style={{ color: '#3b82f6', fontWeight: '600', textDecoration: 'none' }}>ไปที่หน้าจัดการ &rarr;</a>
            </div>
            <div style={{ padding: '20px', borderRadius: '16px', border: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
              <h3 style={{ fontWeight: '700', marginBottom: '8px' }}>จัดการเครื่องซักผ้า</h3>
              <p style={{ fontSize: '14px', color: '#64748b', marginBottom: '16px' }}>ติดตั้งเครื่องซักผ้าใหม่ลงในหอพักต่างๆ</p>
              <a href="/admin/washers" style={{ color: '#3b82f6', fontWeight: '600', textDecoration: 'none' }}>ไปที่หน้าจัดการ &rarr;</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

'use client';

import React, { useState, useEffect } from 'react';
import '@/components/styles/report.css';

import { collection, onSnapshot, doc, getDoc, updateDoc, query, where, getDocs } from 'firebase/firestore'; 
import { db } from '../../../lib/firebase';
import { useAuth } from '@/services/AuthContext';

export default function ReportPage() {
  const { ownerData } = useAuth();
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedReport, setSelectedReport] = useState<any | null>(null);
  const [hasMounted, setHasMounted] = useState(false);
  const [activeTab, setActiveTab] = useState<'pending' | 'resolved'>('pending');

  useEffect(() => {
    setHasMounted(true);
    if (!ownerData?.id) return;

    let unsubscribeReports: () => void;

    const setupReportsListener = async () => {
      try {
        const dormsQ = query(collection(db, 'DORMITORY'), where('Owner_ID', '==', ownerData.id));
        const dormsSnapshot = await getDocs(dormsQ);
        const dormIds = dormsSnapshot.docs.map(doc => doc.id);
        const dormMap = new Map();
        dormsSnapshot.docs.forEach(d => dormMap.set(d.id, d.data()));

        if (dormIds.length === 0) {
          setReports([]);
          setLoading(false);
          return;
        }

        const reportRef = collection(db, 'REPORT');
        const q = query(reportRef, where('Dormitory_ID', 'in', dormIds));

        unsubscribeReports = onSnapshot(q, async (snapshot) => {
          const userCache = new Map();
          const washerCache = new Map();

          const reportsPromises = snapshot.docs.map(async (document) => {
            const data = document.data();
            let dormData = dormMap.get(data.Dormitory_ID);
            
            let userName = "ไม่ระบุชื่อ";
            let userPhone = "ไม่ระบุเบอร์โทร";
            let washerName = "ไม่ระบุเครื่อง";

            // ดึงข้อมูล User
            if (data.User_ID) {
              if (!userCache.has(data.User_ID)) {
                const userSnap = await getDoc(doc(db, 'USER', data.User_ID));
                userCache.set(data.User_ID, userSnap.exists() ? userSnap.data() : null);
              }
              const userData = userCache.get(data.User_ID);
              if (userData) {
                userName = userData.User_name || "ไม่ระบุชื่อ";
                userPhone = userData.User_phone || "ไม่ระบุเบอร์โทร";
              }
            }

            // ดึงข้อมูล Washer_name
            if (data.Washer_ID) {
              if (!washerCache.has(data.Washer_ID)) {
                const washerSnap = await getDoc(doc(db, 'WASHER', data.Washer_ID));
                washerCache.set(data.Washer_ID, washerSnap.exists() ? washerSnap.data() : null);
              }
              const washerData = washerCache.get(data.Washer_ID);
              if (washerData) {
                washerName = washerData.Washer_name || "เครื่องที่ " + data.Washer_ID.substring(0,4);
              }
            }

            return {
              id: document.id,
              problem: data.Report_name || "ไม่ได้ระบุปัญหา",
              detail: data.Report_detail || "ไม่มีรายละเอียดเพิ่มเติม",
              dormName: dormData?.Dormitory_name || "ไม่ระบุหอพัก",
              washerName: washerName,
              date: data.Report_timestamp 
                ? data.Report_timestamp.toDate().toLocaleString('th-TH') 
                : "ไม่ระบุวันที่",
              timestamp: data.Report_timestamp?.toDate() || new Date(0),
              userName: userName,
              userPhone: userPhone,
              status: data.Report_status || "รอการแก้ไข",
              imageUrl: data.Report_image || null,
              washerId: data.Washer_ID
            };
          });

          const reportsData = await Promise.all(reportsPromises);
          reportsData.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime()); 
          setReports(reportsData);
          setLoading(false);
        });
      } catch (error) {
        console.error("Error setting up reports listener:", error);
        setLoading(false);
      }
    };

    setupReportsListener();

    return () => {
      if (unsubscribeReports) unsubscribeReports();
    };
  }, [ownerData?.id]);

  const handleUpdateStatus = async (report: any) => {
    if (window.confirm(`คุณต้องการทำรายการนี้ว่า 'แก้ไขแล้ว' ใช่หรือไม่?\n(เครื่อง: ${report.washerName} จะกลับเป็นปกติ)`)) {
      try {
        const reportRef = doc(db, 'REPORT', report.id);
        await updateDoc(reportRef, {
          Report_status: 'แก้ไขแล้ว'
        });

        if (report.washerId) {
          const washerRef = doc(db, 'WASHER', report.washerId);
          await updateDoc(washerRef, {
            Washer_status: 'ready'
          });
        }

        setSelectedReport(null);
        alert('อัปเดตสถานะเรียบร้อยแล้ว เครื่องซักผ้ากลับมาพร้อมใช้งาน');
      } catch (error) {
        console.error("Error updating document: ", error);
        alert('เกิดข้อผิดพลาดในการอัปเดตข้อมูล');
      }
    }
  };

  const pendingReports = reports.filter(r => r.status === 'รอการแก้ไข');
  const resolvedReports = reports.filter(r => r.status === 'แก้ไขแล้ว');

  if (!hasMounted) return null;
  if (loading) return <div className="loading-container">กำลังดึงข้อมูลรายงาน...</div>;

  return (
    <div className="report-container">
        <h1 className="report-title">จัดการการแจ้งปัญหา</h1>

        <div className="report-tabs">
          <button 
            className={`tab-btn ${activeTab === 'pending' ? 'active' : ''}`}
            onClick={() => setActiveTab('pending')}
          >
            รอการแก้ไข ({pendingReports.length})
          </button>
          <button 
            className={`tab-btn ${activeTab === 'resolved' ? 'active' : ''}`}
            onClick={() => setActiveTab('resolved')}
          >
            แก้ไขแล้ว ({resolvedReports.length})
          </button>
        </div>

        <div className="table-wrapper">
          <table className="report-table">
              <thead className="report-thead">
                  <tr>
                      <th className="report-th">ลำดับที่</th>
                      <th className="report-th">ปัญหา</th>
                      <th className="report-th">ชื่อหอพัก</th>
                      <th className="report-th">เครื่องที่</th>
                      <th className="report-th">วันที่รายงาน</th>
                      <th className="report-th">ผู้รายงาน</th>
                      <th className="report-th">ดูรายละเอียด</th>
                  </tr>
              </thead>
              <tbody>
                  {(activeTab === 'pending' ? pendingReports : resolvedReports).length === 0 ? (
                      <tr>
                          <td colSpan={7} style={{textAlign: 'center', padding: '40px', color: '#64748b'}}>
                            ไม่พบรายการในส่วนนี้
                          </td>
                      </tr>
                  ) : (
                      (activeTab === 'pending' ? pendingReports : resolvedReports).map((report, index) => (
                          <tr key={report.id} className="report-tr">
                              <td className="report-td">{index + 1}</td>
                              <td className="report-td">{report.problem}</td>
                              <td className="report-td">{report.dormName}</td>
                              <td className="report-td" style={{fontWeight: 'bold', color: '#1e293b'}}>{report.washerName}</td>
                              <td className="report-td">{report.date}</td>
                              <td className="report-td">{report.userName}</td>
                              <td className="report-td">
                                  <button className="view-btn" onClick={() => setSelectedReport(report)}>View</button>
                              </td>
                          </tr>
                      ))
                  )}
              </tbody>
          </table>
        </div>

        {selectedReport && (
            <div className="modal-overlay" onClick={() => setSelectedReport(null)}>
                <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                    <div className="modal-header">
                        <h2>รายละเอียดการแจ้งปัญหา</h2>
                        <button className="close-btn" onClick={() => setSelectedReport(null)}>×</button>
                    </div>
                    
                    <div className="modal-body">
                        <div className="info-grid">
                            <p><strong>ปัญหา:</strong> {selectedReport.problem}</p>
                            <p><strong>สถานะ:</strong> <span className={selectedReport.status === 'รอการแก้ไข' ? 'text-pending' : 'text-success'}>{selectedReport.status}</span></p>
                            <p><strong>หอพัก:</strong> {selectedReport.dormName}</p>
                            <p><strong>เครื่องที่:</strong> <span style={{color: '#3b82f6', fontWeight: 'bold'}}>{selectedReport.washerName}</span></p>
                            <p><strong>วันที่รายงาน:</strong> {selectedReport.date}</p>
                            <p><strong>ผู้รายงาน:</strong> {selectedReport.userName}</p>
                            <p><strong>เบอร์โทร:</strong> {selectedReport.userPhone}</p>
                        </div>
                        <div className="detail-section">
                            <strong>รายละเอียดเพิ่มเติม:</strong>
                            <p className="detail-text">{selectedReport.detail}</p>
                        </div>
                        
                        {selectedReport.imageUrl && (
                            <div className="image-section">
                                <strong>รูปภาพประกอบ:</strong><br/>
                                <img src={selectedReport.imageUrl} alt="Report" className="report-img-large" />
                            </div>
                        )}
                    </div>

                    <div className="modal-footer">
                        {selectedReport.status === 'รอการแก้ไข' && (
                            <button 
                                className="check-btn" 
                                style={{backgroundColor: '#10b981'}}
                                onClick={() => handleUpdateStatus(selectedReport)}
                            >
                                ✓ ดำเนินการแก้ไขแล้ว
                            </button>
                        )}
                        <button className="delete-btn-text" onClick={() => setSelectedReport(null)}>ปิดหน้าต่าง</button>
                    </div>
                </div>
            </div>
        )}
    </div>
  );
}

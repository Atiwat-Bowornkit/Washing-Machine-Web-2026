'use client';

import React, { useState, useEffect } from 'react';
import '@/components/styles/report.css';

import { collection, onSnapshot, doc, getDoc, updateDoc, query, where, getDocs, writeBatch } from 'firebase/firestore'; 
import { db } from '@/lib/firebase';
import { useAuth } from '@/services/AuthContext';
import { ReportData, WasherData, UserData } from '@/types/database';

interface ReportItem {
  id: string;
  problem: string;
  detail: string;
  dormName: string;
  washerName: string;
  date: string;
  timestamp: Date;
  userName: string;
  userPhone: string;
  status: 'pending' | 'success';
  imageUrl: string | null;
  washerId: string;
}

export default function ReportPage() {
  const { ownerData } = useAuth();
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedReport, setSelectedReport] = useState<ReportItem | null>(null);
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
        const dormIds = dormsSnapshot.docs.map(d => d.id);
        const dormMap = new Map();
        dormsSnapshot.docs.forEach(d => dormMap.set(d.id, d.data()));

        if (dormIds.length === 0) {
          setReports([]);
          setLoading(false);
          return;
        }

        const washersQ = query(collection(db, 'WASHER'), where('Dormitory_ID', 'in', dormIds));
        const washersSnapshot = await getDocs(washersQ);
        const washerMap = new Map<string, WasherData>();
        washersSnapshot.docs.forEach(d => washerMap.set(d.id, { id: d.id, ...d.data() } as WasherData));

        const dormChunks: string[][] = [];
        for (let i = 0; i < dormIds.length; i += 30) {
          dormChunks.push(dormIds.slice(i, i + 30));
        }

        const userCache = new Map<string, UserData | null>();
        const unsubscribeList: (() => void)[] = [];
        const reportChunksMap = new Map<number, ReportItem[]>();

        dormChunks.forEach((chunk, chunkIndex) => {
          const q = query(collection(db, 'REPORT'), where('Dormitory_ID', 'in', chunk));

          const unsub = onSnapshot(q, async (snapshot) => {
            const docs = snapshot.docs;
            
            // หา User_ID ที่ยังไม่มีใน Cache
            const missingUserIds = Array.from(new Set(
              docs.map(d => d.data().User_ID).filter(id => id && !userCache.has(id))
            )) as string[];

            if (missingUserIds.length > 0) {
              await Promise.all(missingUserIds.map(async (uid) => {
                try {
                  const userSnap = await getDoc(doc(db, 'USER', uid));
                  userCache.set(uid, userSnap.exists() ? userSnap.data() as UserData : null);
                } catch (err) {
                  console.error("Error fetching user for report:", uid, err);
                }
              }));
            }

            const chunkData: ReportItem[] = docs.map((document) => {
              const data = document.data() as ReportData;
              const dormData = dormMap.get(data.Dormitory_ID);
              
              let userName = "ไม่ระบุชื่อ";
              let userPhone = "ไม่ระบุเบอร์โทร";
              let washerName = "ไม่ระบุเครื่อง";

              if (data.User_ID) {
                const userData = userCache.get(data.User_ID);
                if (userData) {
                  userName = userData.User_name || "ไม่ระบุชื่อ";
                  userPhone = userData.User_phone || "ไม่ระบุเบอร์โทร";
                }
              }

              const washerData = washerMap.get(data.Washer_ID);
              if (washerData) {
                washerName = washerData.Washer_name || "เครื่องที่ " + data.Washer_ID.substring(0,4);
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
                status: data.Report_status || "pending",
                imageUrl: data.Report_image || null,
                washerId: data.Washer_ID
              };
            });

            reportChunksMap.set(chunkIndex, chunkData);

            // Aggregate all chunks and sort
            const allReports = Array.from(reportChunksMap.values()).flat();
            allReports.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime()); 
            setReports(allReports);
            setLoading(false);
          });

          unsubscribeList.push(unsub);
        });

        unsubscribeReports = () => unsubscribeList.forEach(u => u());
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

  const handleUpdateStatus = async (report: ReportItem, newStatus: 'success' | 'pending') => {
    const confirmMsg = newStatus === 'success' 
      ? `คุณต้องการทำรายการนี้ว่า 'ดำเนินการแก้ไขแล้ว' ใช่หรือไม่?\n(เครื่อง: ${report.washerName} จะกลับเป็นปกติ)`
      : `คุณต้องการยกเลิกสถานะแก้ไขแล้ว ใช่หรือไม่?\n(เครื่อง: ${report.washerName} จะกลับเป็นปิดปรับปรุง)`;

    if (window.confirm(confirmMsg)) {
      try {
        const reportRef = doc(db, 'REPORT', report.id);
        await updateDoc(reportRef, {
          Report_status: newStatus
        });

        if (report.washerId) {
          const washerRef = doc(db, 'WASHER', report.washerId);
          await updateDoc(washerRef, {
            Washer_status: newStatus === 'success' ? 'ready' : 'maintenance'
          });
        }

        setSelectedReport(null);
        alert('อัปเดตสถานะเรียบร้อยแล้ว');
      } catch (error) {
        console.error("Error updating document: ", error);
        alert('เกิดข้อผิดพลาดในการอัปเดตข้อมูล');
      }
    }
  };

  const handleUpdateAll = async () => {
    const pendingList = reports.filter(r => r.status === 'pending');
    if (pendingList.length === 0) return;

    if (window.confirm(`คุณต้องการเปลี่ยนสถานะ 'ทั้งหมด' (${pendingList.length} รายการ) เป็น 'แก้ไขแล้ว' ใช่หรือไม่?`)) {
      try {
        const batch = writeBatch(db);
        
        pendingList.forEach(report => {
          const reportRef = doc(db, 'REPORT', report.id);
          batch.update(reportRef, { Report_status: 'success' });
          
          if (report.washerId) {
            const washerRef = doc(db, 'WASHER', report.washerId);
            batch.update(washerRef, { Washer_status: 'ready' });
          }
        });

        await batch.commit();
        alert('อัปเดตสถานะทั้งหมดเรียบร้อยแล้ว');
      } catch (error) {
        console.error("Error updating all reports:", error);
        alert('เกิดข้อผิดพลาดในการอัปเดตข้อมูลทั้งหมด');
      }
    }
  };

  const pendingReports = reports.filter(r => r.status === 'pending');
  const resolvedReports = reports.filter(r => r.status === 'success');

  if (!hasMounted) return null;
  if (loading) return <div className="loading-container">กำลังดึงข้อมูลรายงาน...</div>;

  return (
    <div className="report-container">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
          <h1 className="report-title" style={{ margin: 0 }}>จัดการการแจ้งปัญหา</h1>
          {activeTab === 'pending' && pendingReports.length > 0 && (
            <button 
              onClick={handleUpdateAll}
              style={{ 
                backgroundColor: '#10b981', 
                color: 'white', 
                border: 'none', 
                padding: '10px 20px', 
                borderRadius: '12px', 
                fontWeight: '700', 
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 4px 6px -1px rgba(16, 185, 129, 0.3)'
              }}
            >
              <i className="fa-solid fa-check-double"></i>
              แก้ไขทั้งหมด
            </button>
          )}
        </div>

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
                      <th className="report-th">ลำดับ</th>
                      <th className="report-th">ปัญหา</th>
                      <th className="report-th">เครื่องที่</th>
                      <th className="report-th">วันที่รายงาน</th>
                      <th className="report-th">ผู้แจ้ง</th>
                      <th className="report-th" style={{ textAlign: 'center' }}>รายละเอียด</th>
                      <th className="report-th" style={{ textAlign: 'center' }}>จัดการ</th>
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
                              <td className="report-td" style={{fontWeight: 'bold', color: '#1e293b'}}>{report.washerName}</td>
                              <td className="report-td">{report.date}</td>
                              <td className="report-td">{report.userName}</td>
                              <td className="report-td" style={{ textAlign: 'center' }}>
                                  <button className="view-btn" onClick={() => setSelectedReport(report)}>View</button>
                              </td>
                              <td className="report-td" style={{ textAlign: 'center' }}>
                                  {report.status === 'pending' ? (
                                    <button 
                                      onClick={() => handleUpdateStatus(report, 'success')}
                                      className="action-icon-btn btn-success-outline"
                                      title="ดำเนินการแก้ไขแล้ว"
                                    >
                                      <i className="fa-solid fa-check"></i>
                                    </button>
                                  ) : (
                                    <button 
                                      onClick={() => handleUpdateStatus(report, 'pending')}
                                      className="action-icon-btn btn-gray-outline"
                                      title="ยกเลิกสถานะแก้ไขแล้ว"
                                    >
                                      <i className="fa-solid fa-rotate-left"></i>
                                    </button>
                                  )}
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
                            <p><strong>สถานะ:</strong> <span className={selectedReport.status === 'pending' ? 'text-pending' : 'text-success'}>{selectedReport.status === 'pending' ? 'รอการแก้ไข' : 'แก้ไขแล้ว'}</span></p>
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
                        {selectedReport.status === 'pending' && (
                            <button 
                                className="check-btn" 
                                style={{backgroundColor: '#10b981'}}
                                onClick={() => handleUpdateStatus(selectedReport, 'success')}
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

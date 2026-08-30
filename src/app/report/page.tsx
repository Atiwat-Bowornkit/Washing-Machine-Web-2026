'use client';

import React, { useState, useEffect } from 'react';
import '@/components/styles/report.css';

import { collection, onSnapshot, doc, getDoc, updateDoc, query, where, getDocs, writeBatch, documentId } from 'firebase/firestore'; 
import { db } from '@/lib/firebase';
import { useAuth } from '@/services/AuthContext';
import { ReportData, WasherData, UserData, parseReportStatus } from '@/types/database';
import { fetchOwnerDormitoryIds } from '@/lib/dormitoryUtils';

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
  const [selectedReportIds, setSelectedReportIds] = useState<string[]>([]);
  const [selectedProblem, setSelectedProblem] = useState<string>('');
  const [selectedWasher, setSelectedWasher] = useState<string>('');
  const [selectedUser, setSelectedUser] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [openFilterCol, setOpenFilterCol] = useState<string | null>(null);
  const [hasMounted, setHasMounted] = useState(false);
  const [activeTab, setActiveTab] = useState<'pending' | 'resolved'>('pending');

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('.th-dropdown-menu') && !target.closest('.th-filter-btn')) {
        setOpenFilterCol(null);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    setHasMounted(true);
    if (!ownerData?.id) return;

    let unsubscribeReports: () => void;

    const setupReportsListener = async () => {
      try {
        const dormIds = await fetchOwnerDormitoryIds(ownerData.id);

        if (dormIds.length === 0) {
          setReports([]);
          setLoading(false);
          return;
        }

        const dormMap = new Map();
        for (let i = 0; i < dormIds.length; i += 30) {
          const chunk = dormIds.slice(i, i + 30);
          const dormsSnapshot = await getDocs(query(collection(db, 'DORMITORY'), where(documentId(), 'in', chunk)));
          dormsSnapshot.docs.forEach(d => dormMap.set(d.id, d.data()));
        }

        const washersSnapshot = await getDocs(query(collection(db, 'WASHER'), where('Dormitory_ID', 'in', dormIds.slice(0, 30))));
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

              const ts = data.Report_timestamp || data.created_at;
              const statusNormalized = parseReportStatus(data.Report_status);

              return {
                id: document.id,
                problem: data.Report_name || "ไม่ได้ระบุปัญหา",
                detail: data.Report_detail || "ไม่มีรายละเอียดเพิ่มเติม",
                dormName: dormData?.Dormitory_name || "ไม่ระบุหอพัก",
                washerName: washerName,
                date: ts ? ts.toDate().toLocaleString('th-TH') : "ไม่ระบุวันที่",
                timestamp: ts?.toDate() || new Date(0),
                userName: userName,
                userPhone: userPhone,
                status: statusNormalized,
                imageUrl: data.Report_image || null,
                washerId: data.Washer_ID
              };
            });

            reportChunksMap.set(chunkIndex, chunkData);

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

  const handleUpdateStatus = async (report: ReportItem) => {
    const confirmMsg = `คุณต้องการทำรายการนี้ว่า 'ดำเนินการแก้ไขแล้ว' ใช่หรือไม่?\n(เครื่อง: ${report.washerName} จะเปลี่ยนเป็นพร้อมใช้งาน)`;

    if (window.confirm(confirmMsg)) {
      try {
        const reportRef = doc(db, 'REPORT', report.id);
        await updateDoc(reportRef, {
          Report_status: '1'
        });

        if (report.washerId) {
          const washerRef = doc(db, 'WASHER', report.washerId);
          await updateDoc(washerRef, {
            Washer_status: '0'
          });
        }

        setSelectedReportIds(prev => prev.filter(id => id !== report.id));
        setSelectedReport(null);
        alert('อัปเดตสถานะเรียบร้อยแล้ว');
      } catch (error) {
        console.error("Error updating document: ", error);
        alert('เกิดข้อผิดพลาดในการอัปเดตข้อมูล');
      }
    }
  };

  // ดึงรายการปัญหาทั้งหมดสำหรับ Filter
  const problemOptions = Array.from(
    new Set(reports.map(r => r.problem).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'th'));

  // ดึงรายชื่อเครื่องซักผ้าทั้งหมดสำหรับ Dropdown
  const washerOptions = Array.from(
    new Set(reports.map(r => r.washerName).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));

  // ดึงรายชื่อผู้รายงานทั้งหมดสำหรับ Filter
  const userOptions = Array.from(
    new Set(reports.map(r => r.userName).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'th'));

  // ฟังก์ชันตรวจสอบช่วงวันที่ (รองรับทั้ง startDate และ endDate)
  const isDateInRange = (ts: Date, startStr: string, endStr: string) => {
    if (startStr) {
      const [sYear, sMonth, sDay] = startStr.split('-').map(Number);
      const start = new Date(sYear, sMonth - 1, sDay, 0, 0, 0, 0);
      if (ts.getTime() < start.getTime()) return false;
    }
    if (endStr) {
      const [eYear, eMonth, eDay] = endStr.split('-').map(Number);
      const end = new Date(eYear, eMonth - 1, eDay, 23, 59, 59, 999);
      if (ts.getTime() > end.getTime()) return false;
    }
    return true;
  };

  // ฟังก์ชันกรองตามเงื่อนไขทั้งหมด
  const filterReport = (report: ReportItem) => {
    if (selectedProblem && report.problem !== selectedProblem) {
      return false;
    }
    if (selectedWasher && report.washerName !== selectedWasher) {
      return false;
    }
    if (selectedUser && report.userName !== selectedUser) {
      return false;
    }
    if (!isDateInRange(report.timestamp, startDate, endDate)) {
      return false;
    }
    return true;
  };

  const pendingReports = reports.filter(r => r.status === 'pending');
  const resolvedReports = reports.filter(r => r.status === 'success');

  const filteredPendingReports = pendingReports.filter(filterReport);
  const filteredResolvedReports = resolvedReports.filter(filterReport);
  const displayReports = activeTab === 'pending' ? filteredPendingReports : filteredResolvedReports;

  const isAllSelected = filteredPendingReports.length > 0 && 
    filteredPendingReports.every(r => selectedReportIds.includes(r.id));

  const handleToggleSelect = (id: string) => {
    setSelectedReportIds(prev => 
      prev.includes(id) ? prev.filter(itemId => itemId !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      const visibleIds = new Set(filteredPendingReports.map(r => r.id));
      setSelectedReportIds(prev => prev.filter(id => !visibleIds.has(id)));
    } else {
      const visibleIds = filteredPendingReports.map(r => r.id);
      setSelectedReportIds(prev => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleResolveSelected = async () => {
    const selectedList = reports.filter(r => selectedReportIds.includes(r.id) && r.status === 'pending');
    if (selectedList.length === 0) return;

    if (window.confirm(`คุณต้องการทำรายการที่เลือก (${selectedList.length} รายการ) ว่า 'ดำเนินการแก้ไขแล้ว' ใช่หรือไม่?\n(เครื่องซักผ้าที่เกี่ยวข้องจะเปลี่ยนเป็นพร้อมใช้งาน)`)) {
      try {
        const batch = writeBatch(db);
        
        selectedList.forEach(report => {
          const reportRef = doc(db, 'REPORT', report.id);
          batch.update(reportRef, { Report_status: '1' });
          
          if (report.washerId) {
            const washerRef = doc(db, 'WASHER', report.washerId);
            batch.update(washerRef, { Washer_status: '0' });
          }
        });

        await batch.commit();
        setSelectedReportIds([]);
        alert(`อัปเดตสถานะ ${selectedList.length} รายการเรียบร้อยแล้ว`);
      } catch (error) {
        console.error("Error batch updating: ", error);
        alert('เกิดข้อผิดพลาดในการอัปเดตข้อมูล');
      }
    }
  };

  const handleTabChange = (tab: 'pending' | 'resolved') => {
    setActiveTab(tab);
    setSelectedReportIds([]);
  };

  const handleClearFilters = () => {
    setSelectedProblem('');
    setSelectedWasher('');
    setSelectedUser('');
    setStartDate('');
    setEndDate('');
    setOpenFilterCol(null);
  };

  const hasActiveFilter = Boolean(selectedProblem || selectedWasher || selectedUser || startDate || endDate);

  if (!hasMounted) return null;
  if (loading) return <div className="loading-container">กำลังดึงข้อมูลรายงาน...</div>;

  return (
    <div className="report-container">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px', flexWrap: 'wrap', gap: '16px' }}>
          <h1 className="report-title" style={{ margin: 0 }}>จัดการการแจ้งปัญหา</h1>
          {activeTab === 'pending' && pendingReports.length > 0 && (
            <button 
              onClick={handleResolveSelected}
              disabled={selectedReportIds.length === 0}
              style={{ 
                backgroundColor: selectedReportIds.length > 0 ? '#10b981' : '#94a3b8', 
                color: 'white', 
                border: 'none', 
                padding: '10px 20px', 
                borderRadius: '12px', 
                fontWeight: '700', 
                cursor: selectedReportIds.length > 0 ? 'pointer' : 'not-allowed',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                opacity: selectedReportIds.length > 0 ? 1 : 0.6,
                transition: 'all 0.2s ease',
                boxShadow: selectedReportIds.length > 0 ? '0 4px 6px -1px rgba(16, 185, 129, 0.3)' : 'none'
              }}
            >
              <i className="fa-solid fa-check-double"></i>
              {selectedReportIds.length > 0 ? `แก้ไขที่เลือก (${selectedReportIds.length})` : 'แก้ไขที่เลือก'}
            </button>
          )}
        </div>

        {/* แถบควบคุม: แท็บอยู่ฝั่งซ้าย และตัวกรองอยู่ฝั่งขวาในระดับเดียวกัน */}
        <div className="report-controls-wrapper">
          <div className="report-tabs">
            <button 
              className={`tab-btn ${activeTab === 'pending' ? 'active' : ''}`}
              onClick={() => handleTabChange('pending')}
            >
              รอการแก้ไข ({pendingReports.length})
            </button>
            <button 
              className={`tab-btn ${activeTab === 'resolved' ? 'active' : ''}`}
              onClick={() => handleTabChange('resolved')}
            >
              แก้ไขแล้ว ({resolvedReports.length})
            </button>
          </div>

          {/* แถบตัวกรองข้อมูล (Filter Bar) อยู่ฝั่งตรงข้าม */}
          <div className="report-filter-bar">
            <div className="filter-group">
              <label className="filter-label">
                <i className="fa-solid fa-calendar-days" style={{ color: '#3b82f6' }}></i> ช่วงเวลา:
              </label>
              <input
                type="date"
                className="filter-date-input"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                title="ตั้งแต่วันที่"
                aria-label="ตั้งแต่วันที่"
              />
              <span style={{ color: '#64748b', fontSize: '13px', fontWeight: 600 }}>ถึง</span>
              <input
                type="date"
                className="filter-date-input"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                title="ถึงวันที่"
                aria-label="ถึงวันที่"
              />
            </div>

            {/* Active column filter badges */}
            {selectedProblem && (
              <span className="active-filter-chip">
                ปัญหา: {selectedProblem}
                <i className="fa-solid fa-xmark" onClick={() => setSelectedProblem('')} title="ลบตัวกรองนี้"></i>
              </span>
            )}
            {selectedWasher && (
              <span className="active-filter-chip">
                เครื่อง: {selectedWasher}
                <i className="fa-solid fa-xmark" onClick={() => setSelectedWasher('')} title="ลบตัวกรองนี้"></i>
              </span>
            )}
            {selectedUser && (
              <span className="active-filter-chip">
                ผู้แจ้ง: {selectedUser}
                <i className="fa-solid fa-xmark" onClick={() => setSelectedUser('')} title="ลบตัวกรองนี้"></i>
              </span>
            )}

            {hasActiveFilter && (
              <button className="clear-filter-btn" onClick={handleClearFilters} title="ล้างตัวกรองทั้งหมด">
                <i className="fa-solid fa-rotate-left"></i> ล้างตัวกรอง
              </button>
            )}

            <div className="filter-count-badge">
              แสดง <strong>{displayReports.length}</strong>/{activeTab === 'pending' ? pendingReports.length : resolvedReports.length}
            </div>
          </div>
        </div>

        <div className="table-wrapper">
          <table className="report-table">
              <thead className="report-thead">
                  <tr>
                      {activeTab === 'pending' && (
                        <th className="report-th" style={{ width: '48px', textAlign: 'center' }}>
                          <input 
                            type="checkbox"
                            checked={isAllSelected}
                            onChange={handleToggleSelectAll}
                            aria-label="เลือกทั้งหมด"
                            style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#3b82f6' }}
                          />
                        </th>
                      )}
                      <th className="report-th" style={{ width: '60px' }}>ลำดับ</th>
                      
                      {/* ปัญหา Dropdown Filter */}
                      <th className="report-th" style={{ position: 'relative' }}>
                        <div className="th-content">
                          <span>ปัญหา</span>
                          <button 
                            className={`th-filter-btn ${selectedProblem ? 'active' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenFilterCol(openFilterCol === 'problem' ? null : 'problem');
                            }}
                            title="กรองตามปัญหา"
                            type="button"
                          >
                            <i className="fa-solid fa-filter"></i>
                            {selectedProblem && <span className="filter-dot"></span>}
                          </button>
                        </div>
                        {openFilterCol === 'problem' && (
                          <div className="th-dropdown-menu" onClick={(e) => e.stopPropagation()}>
                            <div className="th-dropdown-header">
                              <span>กรองตามปัญหา</span>
                              {selectedProblem && (
                                <button className="th-dropdown-clear" onClick={() => { setSelectedProblem(''); setOpenFilterCol(null); }}>
                                  ล้าง
                                </button>
                              )}
                            </div>
                            <div className="th-dropdown-list">
                              <button 
                                type="button"
                                className={`th-dropdown-item ${!selectedProblem ? 'selected' : ''}`}
                                onClick={() => { setSelectedProblem(''); setOpenFilterCol(null); }}
                              >
                                <span>ทั้งหมด</span>
                                {!selectedProblem && <i className="fa-solid fa-check"></i>}
                              </button>
                              {problemOptions.map((pName) => (
                                <button 
                                  key={pName} 
                                  type="button"
                                  className={`th-dropdown-item ${selectedProblem === pName ? 'selected' : ''}`}
                                  onClick={() => { setSelectedProblem(pName); setOpenFilterCol(null); }}
                                >
                                  <span>{pName}</span>
                                  {selectedProblem === pName && <i className="fa-solid fa-check"></i>}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </th>

                      {/* เครื่องที่ Dropdown Filter */}
                      <th className="report-th" style={{ position: 'relative' }}>
                        <div className="th-content">
                          <span>เครื่องที่</span>
                          <button 
                            className={`th-filter-btn ${selectedWasher ? 'active' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenFilterCol(openFilterCol === 'washer' ? null : 'washer');
                            }}
                            title="กรองตามเครื่องซักผ้า"
                            type="button"
                          >
                            <i className="fa-solid fa-filter"></i>
                            {selectedWasher && <span className="filter-dot"></span>}
                          </button>
                        </div>
                        {openFilterCol === 'washer' && (
                          <div className="th-dropdown-menu" onClick={(e) => e.stopPropagation()}>
                            <div className="th-dropdown-header">
                              <span>กรองตามเครื่อง</span>
                              {selectedWasher && (
                                <button className="th-dropdown-clear" onClick={() => { setSelectedWasher(''); setOpenFilterCol(null); }}>
                                  ล้าง
                                </button>
                              )}
                            </div>
                            <div className="th-dropdown-list">
                              <button 
                                type="button"
                                className={`th-dropdown-item ${!selectedWasher ? 'selected' : ''}`}
                                onClick={() => { setSelectedWasher(''); setOpenFilterCol(null); }}
                              >
                                <span>ทั้งหมด</span>
                                {!selectedWasher && <i className="fa-solid fa-check"></i>}
                              </button>
                              {washerOptions.map((wName) => (
                                <button 
                                  key={wName} 
                                  type="button"
                                  className={`th-dropdown-item ${selectedWasher === wName ? 'selected' : ''}`}
                                  onClick={() => { setSelectedWasher(wName); setOpenFilterCol(null); }}
                                >
                                  <span>{wName}</span>
                                  {selectedWasher === wName && <i className="fa-solid fa-check"></i>}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </th>

                      <th className="report-th">วันที่รายงาน</th>

                      {/* ผู้แจ้ง Dropdown Filter */}
                      <th className="report-th" style={{ position: 'relative' }}>
                        <div className="th-content">
                          <span>ผู้แจ้ง</span>
                          <button 
                            className={`th-filter-btn ${selectedUser ? 'active' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenFilterCol(openFilterCol === 'user' ? null : 'user');
                            }}
                            title="กรองตามผู้แจ้ง"
                            type="button"
                          >
                            <i className="fa-solid fa-filter"></i>
                            {selectedUser && <span className="filter-dot"></span>}
                          </button>
                        </div>
                        {openFilterCol === 'user' && (
                          <div className="th-dropdown-menu" onClick={(e) => e.stopPropagation()}>
                            <div className="th-dropdown-header">
                              <span>กรองตามผู้แจ้ง</span>
                              {selectedUser && (
                                <button className="th-dropdown-clear" onClick={() => { setSelectedUser(''); setOpenFilterCol(null); }}>
                                  ล้าง
                                </button>
                              )}
                            </div>
                            <div className="th-dropdown-list">
                              <button 
                                type="button"
                                className={`th-dropdown-item ${!selectedUser ? 'selected' : ''}`}
                                onClick={() => { setSelectedUser(''); setOpenFilterCol(null); }}
                              >
                                <span>ทั้งหมด</span>
                                {!selectedUser && <i className="fa-solid fa-check"></i>}
                              </button>
                              {userOptions.map((uName) => (
                                <button 
                                  key={uName} 
                                  type="button"
                                  className={`th-dropdown-item ${selectedUser === uName ? 'selected' : ''}`}
                                  onClick={() => { setSelectedUser(uName); setOpenFilterCol(null); }}
                                >
                                  <span>{uName}</span>
                                  {selectedUser === uName && <i className="fa-solid fa-check"></i>}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </th>

                      <th className="report-th" style={{ textAlign: 'center' }}>รายละเอียด</th>
                      {activeTab === 'pending' && (
                        <th className="report-th" style={{ textAlign: 'center' }}>จัดการ</th>
                      )}
                  </tr>
              </thead>
              <tbody>
                  {displayReports.length === 0 ? (
                      <tr>
                          <td colSpan={activeTab === 'pending' ? 8 : 6} style={{textAlign: 'center', padding: '40px', color: '#64748b'}}>
                            {hasActiveFilter ? 'ไม่พบรายการที่ตรงกับเงื่อนไขการค้นหา' : 'ไม่พบรายการในส่วนนี้'}
                          </td>
                      </tr>
                  ) : (
                      displayReports.map((report, index) => {
                          const isSelected = selectedReportIds.includes(report.id);
                          return (
                            <tr 
                              key={report.id} 
                              className="report-tr"
                              style={isSelected && activeTab === 'pending' ? { backgroundColor: '#f0fdf4' } : undefined}
                            >
                                {activeTab === 'pending' && (
                                  <td className="report-td" style={{ textAlign: 'center' }}>
                                    <input 
                                      type="checkbox"
                                      checked={isSelected}
                                      onChange={() => handleToggleSelect(report.id)}
                                      aria-label={`เลือกรายการ ${report.problem}`}
                                      style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#3b82f6' }}
                                    />
                                  </td>
                                )}
                                <td className="report-td">{index + 1}</td>
                                <td className="report-td">{report.problem}</td>
                                <td className="report-td" style={{fontWeight: 'bold', color: '#1e293b'}}>{report.washerName}</td>
                                <td className="report-td">{report.date}</td>
                                <td className="report-td">{report.userName}</td>
                                <td className="report-td" style={{ textAlign: 'center' }}>
                                    <button className="view-btn" onClick={() => setSelectedReport(report)}>View</button>
                                </td>
                                {activeTab === 'pending' && (
                                  <td className="report-td" style={{ textAlign: 'center' }}>
                                    <button 
                                      onClick={() => handleUpdateStatus(report)}
                                      className="action-icon-btn btn-success-outline"
                                      title="ดำเนินการแก้ไขแล้ว"
                                    >
                                      <i className="fa-solid fa-check"></i>
                                    </button>
                                  </td>
                                )}
                            </tr>
                          );
                      })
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

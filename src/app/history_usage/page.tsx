'use client';

import React, { useState, useEffect } from 'react';
import '@/components/styles/history_usage.css';
import { collection, query, where, getDocs, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/services/AuthContext';
import { UsageHistoryData } from '@/types/database';
import { fetchOwnerDormitoryIds } from '@/lib/dormitoryUtils';

interface HistoryItem {
  id: string;
  washerName: string;
  price: number;
  timestamp: Date;
  status: string;
}

export default function HistoryUsagePage() {
  const { ownerData } = useAuth();
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedWasher, setSelectedWasher] = useState('');
  const [selectedPrice, setSelectedPrice] = useState('');
  const [openFilterCol, setOpenFilterCol] = useState<string | null>(null);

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
    if (!ownerData?.id) return;

    let unsubscribe: () => void;

    const fetchHistory = async () => {
      try {
        // 1. ดึง Dormitory ID ทั้งหมดของ Owner (ผ่าน OWNER_SHIP และ DORMITORY)
        const dormIds = await fetchOwnerDormitoryIds(ownerData.id);

        if (dormIds.length === 0) {
          setHistory([]);
          setLoading(false);
          return;
        }

        // 2. ดึงข้อมูลเครื่องซักผ้าทั้งหมดของหอพักเหล่านี้เพื่อหา Washer_ID
        const washerNameMap = new Map<string, string>();
        const washerIds: string[] = [];

        for (let i = 0; i < dormIds.length; i += 30) {
          const chunk = dormIds.slice(i, i + 30);
          const washersQ = query(collection(db, 'WASHER'), where('Dormitory_ID', 'in', chunk));
          const washersSnapshot = await getDocs(washersQ);
          washersSnapshot.docs.forEach(d => {
            washerNameMap.set(d.id, d.data().Washer_name);
            washerIds.push(d.id);
          });
        }

        if (washerIds.length === 0) {
          setHistory([]);
          setLoading(false);
          return;
        }

        // 3. ติดตาม USAGE_HISTORY โดยใช้ Washer_ID
        const washerChunks: string[][] = [];
        for (let i = 0; i < washerIds.length; i += 30) {
          washerChunks.push(washerIds.slice(i, i + 30));
        }

        const unsubscribeList: (() => void)[] = [];
        const historyChunksMap = new Map<number, HistoryItem[]>();

        washerChunks.forEach((chunk, chunkIndex) => {
          const usageQ = query(
            collection(db, 'USAGE_HISTORY'),
            where('Washer_ID', 'in', chunk) 
          );

          const unsub = onSnapshot(usageQ, (snapshot) => {
            const docs = snapshot.docs;

            const chunkData = docs.map((document) => {
              const data = document.data() as UsageHistoryData;
              const ts = data.UsageHistory_timestamp || data.created_at;
              return {
                id: document.id,
                washerName: washerNameMap.get(data.Washer_ID) || "ไม่ระบุเครื่อง",
                price: data.UsageHistory_price || 0,
                timestamp: ts ? ts.toDate() : new Date(),
                status: 'Completed'
              };
            });

            historyChunksMap.set(chunkIndex, chunkData);

            // รวมข้อมูลจากทุก Chunk และเรียงลำดับใหม่
            const allHistory = Array.from(historyChunksMap.values()).flat();
            allHistory.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

            setHistory(allHistory);
            setLoading(false);
          }, (error) => {
            console.error(`Error in onSnapshot USAGE_HISTORY (Chunk ${chunkIndex}):`, error);
          });
          
          unsubscribeList.push(unsub);
        });

        // Store unsubscribe function
        unsubscribe = () => unsubscribeList.forEach(u => u());

      } catch (error) {
        console.error("Error fetching history:", error);
        setLoading(false);
      }
    };

    fetchHistory();

    return () => {
        if (unsubscribe) unsubscribe();
    };
  }, [ownerData?.id]);

  // ดึงตัวเลือกเครื่องซักผ้าทั้งหมด
  const washerOptions = Array.from(
    new Set(history.map(item => item.washerName).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));

  // ดึงตัวเลือกราคาทั้งหมด
  const priceOptions = Array.from(
    new Set(history.map(item => item.price).filter(p => typeof p === 'number'))
  ).sort((a, b) => a - b);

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

  const filteredHistory = history.filter(item => {
    // กรองด้วย Search Term (ชื่อเครื่อง)
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const matchSearch = item.washerName.toLowerCase().includes(term);
      if (!matchSearch) return false;
    }

    // กรองด้วยช่วงวันที่
    if (!isDateInRange(item.timestamp, startDate, endDate)) {
      return false;
    }

    // กรองด้วยเครื่องซักผ้า
    if (selectedWasher && item.washerName !== selectedWasher) {
      return false;
    }

    // กรองด้วยราคา
    if (selectedPrice && String(item.price) !== selectedPrice) {
      return false;
    }

    return true;
  });

  const totalFilteredIncome = filteredHistory.reduce((sum, item) => sum + (item.price || 0), 0);
  const hasActiveFilter = Boolean(searchTerm || startDate || endDate || selectedWasher || selectedPrice);

  const handleClearFilters = () => {
    setSearchTerm('');
    setStartDate('');
    setEndDate('');
    setSelectedWasher('');
    setSelectedPrice('');
    setOpenFilterCol(null);
  };

  const handleExportCSV = () => {
    if (filteredHistory.length === 0) {
      alert('ไม่มีข้อมูลสำหรับส่งออก');
      return;
    }

    // Header ของ CSV
    const headers = ['วันที่-เวลา', 'เครื่องที่ใช้งาน', 'ราคา (บาท)', 'สถานะ'];
    
    // ข้อมูลใน CSV จากรายการที่กรอง
    const csvData = filteredHistory.map(item => [
      `"${item.timestamp.toLocaleString('th-TH')}"`,
      `"${item.washerName}"`,
      item.price,
      'สำเร็จ'
    ]);

    // รวมหัวข้อและข้อมูล
    const csvContent = [headers, ...csvData]
      .map(e => e.join(","))
      .join("\n");

    // สร้างไฟล์และดาวน์โหลด (ใช้ BOM เพื่อให้อ่านภาษาไทยใน Excel ได้)
    const blob = new Blob(["\ufeff" + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `ประวัติการใช้งาน_${new Date().toLocaleDateString('th-TH')}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="history-container">
      <div className="history-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <h1 className="history-title" style={{ margin: 0 }}>ประวัติการใช้งาน</h1>
        <button 
          onClick={handleExportCSV}
          style={{ 
            backgroundColor: '#10b981', color: 'white', border: 'none', 
            padding: '10px 20px', borderRadius: '12px', fontWeight: '700', cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 6px -1px rgba(16, 185, 129, 0.3)'
          }}
        >
          <i className="fa-solid fa-file-export"></i> ส่งออกข้อมูล (CSV)
        </button>
      </div>

      <div className="history-card">
        {/* แถบตัวกรองและค้นหา (Filter & Search Bar) */}
        <div className="filter-bar">
          <div className="filter-item search-wrapper">
            <input 
              type="text" 
              placeholder="ค้นหาชื่อเครื่องซักผ้า..." 
              className="search-input"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="filter-item">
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
          {selectedWasher && (
            <span className="active-filter-chip">
              เครื่อง: {selectedWasher}
              <i className="fa-solid fa-xmark" onClick={() => setSelectedWasher('')} title="ลบตัวกรองนี้"></i>
            </span>
          )}
          {selectedPrice && (
            <span className="active-filter-chip">
              ราคา: ฿{selectedPrice}
              <i className="fa-solid fa-xmark" onClick={() => setSelectedPrice('')} title="ลบตัวกรองนี้"></i>
            </span>
          )}

          {hasActiveFilter && (
            <button className="clear-filter-btn" onClick={handleClearFilters} title="ล้างตัวกรองทั้งหมด">
              <i className="fa-solid fa-rotate-left"></i> ล้างตัวกรอง
            </button>
          )}

          <div className="filter-summary-badge">
            <span className="summary-item">
              <i className="fa-solid fa-list-check summary-icon-count"></i>
              <span>แสดง <strong className="summary-highlight">{filteredHistory.length}</strong> รายการ</span>
            </span>
            <span className="summary-divider"></span>
            <span className="summary-item">
              <i className="fa-solid fa-coins summary-icon-revenue"></i>
              <span>รายได้รวม <strong className="summary-revenue">฿{totalFilteredIncome.toLocaleString()}</strong></span>
            </span>
          </div>
        </div>

        <div className="history-table-wrapper">
          <table className="history-table">
            <thead>
              <tr>
                <th style={{ width: '60px' }}>ลำดับ</th>
                <th>วันที่ - เวลา</th>

                {/* เครื่องที่ใช้งาน Dropdown Filter */}
                <th style={{ position: 'relative' }}>
                  <div className="th-content">
                    <span>เครื่องที่ใช้งาน</span>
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

                {/* ราคา (บาท) Dropdown Filter */}
                <th style={{ position: 'relative' }}>
                  <div className="th-content">
                    <span>ราคา (บาท)</span>
                    <button 
                      className={`th-filter-btn ${selectedPrice ? 'active' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenFilterCol(openFilterCol === 'price' ? null : 'price');
                      }}
                      title="กรองตามราคา"
                      type="button"
                    >
                      <i className="fa-solid fa-filter"></i>
                      {selectedPrice && <span className="filter-dot"></span>}
                    </button>
                  </div>
                  {openFilterCol === 'price' && (
                    <div className="th-dropdown-menu" onClick={(e) => e.stopPropagation()}>
                      <div className="th-dropdown-header">
                        <span>กรองตามราคา</span>
                        {selectedPrice && (
                          <button className="th-dropdown-clear" onClick={() => { setSelectedPrice(''); setOpenFilterCol(null); }}>
                            ล้าง
                          </button>
                        )}
                      </div>
                      <div className="th-dropdown-list">
                        <button 
                          type="button"
                          className={`th-dropdown-item ${!selectedPrice ? 'selected' : ''}`}
                          onClick={() => { setSelectedPrice(''); setOpenFilterCol(null); }}
                        >
                          <span>ทั้งหมด</span>
                          {!selectedPrice && <i className="fa-solid fa-check"></i>}
                        </button>
                        {priceOptions.map((p) => (
                          <button 
                            key={p} 
                            type="button"
                            className={`th-dropdown-item ${selectedPrice === String(p) ? 'selected' : ''}`}
                            onClick={() => { setSelectedPrice(String(p)); setOpenFilterCol(null); }}
                          >
                            <span>฿ {p}</span>
                            {selectedPrice === String(p) && <i className="fa-solid fa-check"></i>}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </th>

                <th>สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} style={{textAlign: 'center', padding: '40px'}}>กำลังโหลดข้อมูล...</td>
                </tr>
              ) : filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{textAlign: 'center', padding: '40px'}}>
                    {hasActiveFilter ? 'ไม่พบข้อมูลที่ตรงกับเงื่อนไขการค้นหา' : 'ไม่พบข้อมูลประวัติการใช้งาน'}
                  </td>
                </tr>
              ) : (
                filteredHistory.map((item, index) => (
                  <tr key={item.id}>
                    <td>{index + 1}</td>
                    <td className="timestamp-cell">
                      {item.timestamp.toLocaleString('th-TH', { 
                        year: 'numeric', month: 'short', day: 'numeric',
                        hour: '2-digit', minute: '2-digit'
                      })}
                    </td>
                    <td style={{fontWeight: '600'}}>{item.washerName}</td>
                    <td className="price-tag">฿ {item.price}</td>
                    <td>
                      <span className="status-badge status-completed">สำเร็จ</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

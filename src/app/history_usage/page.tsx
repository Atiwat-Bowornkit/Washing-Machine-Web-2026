'use client';

import React, { useState, useEffect, useMemo } from 'react';
import '@/components/styles/history_usage.css';
import { useOwnerData } from '@/services/OwnerDataContext';
import LoadingSpinner from '@/components/LoadingSpinner';

interface HistoryItem {
  id: string;
  washerName: string;
  price: number;
  timestamp: Date;
  status: string;
}

export default function HistoryUsagePage() {
  const { usageHistory, washers, usageLoading: loading } = useOwnerData();
  const [searchTerm, setSearchTerm] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedWasher, setSelectedWasher] = useState('');
  const [selectedPrice, setSelectedPrice] = useState('');
  const [openFilterCol, setOpenFilterCol] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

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

  const washerNameMap = useMemo(() => {
    const map = new Map<string, string>();
    washers.forEach(w => map.set(w.id, w.Washer_name));
    return map;
  }, [washers]);

  const history = useMemo<HistoryItem[]>(() => {
    const items = usageHistory.map(data => {
      const ts = data.UsageHistory_timestamp || data.created_at;
      return {
        id: data.id,
        washerName: washerNameMap.get(data.Washer_ID) || 'ไม่ระบุเครื่อง',
        price: data.UsageHistory_price || 0,
        timestamp: ts ? ts.toDate() : new Date(),
        status: 'Completed',
      };
    });
    items.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
    return items;
  }, [usageHistory, washerNameMap]);

  // ดึงตัวเลือกเครื่องซักผ้าทั้งหมด
  const washerOptions = useMemo(
    () => Array.from(new Set(history.map(item => item.washerName).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'th', { numeric: true })),
    [history]
  );

  // ดึงตัวเลือกราคาทั้งหมด
  const priceOptions = useMemo(
    () => Array.from(new Set(history.map(item => item.price).filter(p => typeof p === 'number'))).sort((a, b) => a - b),
    [history]
  );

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

  const filteredHistory = useMemo(() => {
    return history.filter(item => {
      if (searchTerm) {
        const term = searchTerm.toLowerCase();
        if (!item.washerName.toLowerCase().includes(term)) return false;
      }
      if (!isDateInRange(item.timestamp, startDate, endDate)) {
        return false;
      }
      if (selectedWasher && item.washerName !== selectedWasher) {
        return false;
      }
      if (selectedPrice && String(item.price) !== selectedPrice) {
        return false;
      }
      return true;
    });
  }, [history, searchTerm, startDate, endDate, selectedWasher, selectedPrice]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, startDate, endDate, selectedWasher, selectedPrice, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredHistory.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedHistory = useMemo(() => {
    const startIdx = (safePage - 1) * pageSize;
    return filteredHistory.slice(startIdx, startIdx + pageSize);
  }, [filteredHistory, safePage, pageSize]);

  const totalFilteredIncome = useMemo(
    () => filteredHistory.reduce((sum, item) => sum + (item.price || 0), 0),
    [filteredHistory]
  );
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
                  <td colSpan={5} style={{textAlign: 'center', padding: '40px', color: '#64748b'}}>
                    <LoadingSpinner label="กำลังโหลดข้อมูล..." />
                  </td>
                </tr>
              ) : filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{textAlign: 'center', padding: '40px'}}>
                    {hasActiveFilter ? 'ไม่พบข้อมูลที่ตรงกับเงื่อนไขการค้นหา' : 'ไม่พบข้อมูลประวัติการใช้งาน'}
                  </td>
                </tr>
              ) : (
                paginatedHistory.map((item, index) => (
                  <tr key={item.id}>
                    <td>{(safePage - 1) * pageSize + index + 1}</td>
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

        {!loading && filteredHistory.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginTop: '20px', paddingTop: '16px', borderTop: '1px solid #f1f5f9' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#64748b' }}>
              <span>แสดงแถวละ</span>
              <select
                value={pageSize}
                onChange={e => setPageSize(Number(e.target.value))}
                style={{ padding: '4px 8px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#0f172a', fontWeight: 600 }}
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
              <span>
                ({(safePage - 1) * pageSize + 1} - {Math.min(safePage * pageSize, filteredHistory.length)} จาก {filteredHistory.length.toLocaleString()} รายการ)
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: safePage <= 1 ? '#f1f5f9' : '#ffffff',
                  color: safePage <= 1 ? '#94a3b8' : '#334155',
                  fontWeight: 600,
                  fontSize: '13px',
                  cursor: safePage <= 1 ? 'not-allowed' : 'pointer',
                }}
              >
                ก่อนหน้า
              </button>
              <span style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>
                หน้า {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: safePage >= totalPages ? '#f1f5f9' : '#ffffff',
                  color: safePage >= totalPages ? '#94a3b8' : '#334155',
                  fontWeight: 600,
                  fontSize: '13px',
                  cursor: safePage >= totalPages ? 'not-allowed' : 'pointer',
                }}
              >
                ถัดไป
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

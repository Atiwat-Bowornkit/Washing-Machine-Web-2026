'use client';

import React, { useState, useEffect } from 'react';
import '@/components/styles/dashboard.css';
import '@/components/styles/washer_info.css';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';

import { collection, onSnapshot, query, where, getDocs, doc, updateDoc, documentId } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/services/AuthContext';
import { WasherData, ReportData, UsageHistoryData, parseWasherStatus, parseReportStatus, formatWasherStatusLabel } from '@/types/database';
import { fetchOwnerDormitoryIds, fetchWasherTypesMap } from '@/lib/dormitoryUtils';

interface ChartData {
  name: string;
  revenue: number;
}

const initialDaily: ChartData[] = [
  { name: '00:00-06:00', revenue: 0 }, { name: '06:00-12:00', revenue: 0 }, 
  { name: '12:00-18:00', revenue: 0 }, { name: '18:00-23:59', revenue: 0 }
];

const initialYearly: ChartData[] = [
  { name: 'ม.ค.', revenue: 0 }, { name: 'ก.พ.', revenue: 0 }, { name: 'มี.ค.', revenue: 0 }, 
  { name: 'เม.ย.', revenue: 0 }, { name: 'พ.ค.', revenue: 0 }, { name: 'มิ.ย.', revenue: 0 },
  { name: 'ก.ค.', revenue: 0 }, { name: 'ส.ค.', revenue: 0 }, { name: 'ก.ย.', revenue: 0 },
  { name: 'ต.ค.', revenue: 0 }, { name: 'พ.ย.', revenue: 0 }, { name: 'ธ.ค.', revenue: 0 }
];

export default function DashboardPage() {
  const { ownerData } = useAuth();
  const [timeMode, setTimeMode] = useState('monthly');
  const [dailyData, setDailyData] = useState<ChartData[]>(initialDaily);
  
  // Initialize monthlyData with current month's dates
  const [monthlyData, setMonthlyData] = useState<ChartData[]>(() => {
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return Array.from({ length: daysInMonth }, (_, i) => ({ name: `${i + 1}`, revenue: 0 }));
  });
  
  const [yearlyData, setYearlyData] = useState<ChartData[]>(initialYearly);
  const [customData, setCustomData] = useState<ChartData[]>([]);
  
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [washerStatus, setWasherStatus] = useState({ available: 0, total: 0 });
  const [washers, setWashers] = useState<WasherData[]>([]); 
  const [pendingReports, setPendingReports] = useState(0);
  const [brokenWasherIds, setBrokenWasherIds] = useState<Set<string>>(new Set());
  const [dormNames, setDormNames] = useState<Map<string, string>>(new Map());
  const [selectedWasher, setSelectedWasher] = useState<WasherData | null>(null);

  useEffect(() => {
    if (!ownerData?.id) return;

    let unsubscribeWashersCleanup: () => void;
    let unsubscribeReportsCleanup: () => void;

    const fetchData = async () => {
      try {
        // 1. ดึง Dormitory IDs ทั้งจาก OWNER_SHIP และ DORMITORY (Owner_ID)
        const dormIds = await fetchOwnerDormitoryIds(ownerData.id);

        if (dormIds.length === 0) {
          setWasherStatus({ available: 0, total: 0 });
          setWashers([]);
          setPendingReports(0);
          return;
        }

        // ดึงชื่อหอพัก
        const namesMap = new Map<string, string>();
        for (let i = 0; i < dormIds.length; i += 30) {
          const chunk = dormIds.slice(i, i + 30);
          const dormsSnap = await getDocs(query(collection(db, 'DORMITORY'), where(documentId(), 'in', chunk)));
          dormsSnap.forEach(d => namesMap.set(d.id, d.data().Dormitory_name));
        }
        setDormNames(namesMap);

        // ดึงข้อมูล WASHER_TYPE เพื่อหา Default_price และ Type_name
        const washerTypeMap = await fetchWasherTypesMap();

        // 2. Fetch Washers
        const dormChunks = [];
        for (let i = 0; i < dormIds.length; i += 30) {
          dormChunks.push(dormIds.slice(i, i + 30));
        }

        const washerList: WasherData[] = [];
        const currentWasherIds: string[] = [];

        for (const chunk of dormChunks) {
          const washersSnapshot = await getDocs(query(collection(db, 'WASHER'), where('Dormitory_ID', 'in', chunk)));
          washersSnapshot.forEach(d => {
            const data = d.data() as WasherData;
            const typeInfo = data.Washer_type_ID ? washerTypeMap.get(data.Washer_type_ID) : null;
            const effectiveType = typeInfo?.Type_name || data.Washer_type || 'ฝาหน้า';
            const effectivePrice = typeInfo?.Default_price ?? data.Washer_price ?? 30;

            washerList.push({
              ...data,
              id: d.id,
              Washer_type: effectiveType,
              Washer_price: effectivePrice,
            });
            currentWasherIds.push(d.id);
          });
        }
        
        washerList.sort((a, b) => String(a.Washer_name || "").localeCompare(String(b.Washer_name || "")));
        setWashers(washerList);

        if (currentWasherIds.length > 0) {
          setupUsageListener(currentWasherIds);
        }

        // Subscribe to washers for real-time status updates
        const unsubWashersList: (() => void)[] = [];
        dormChunks.forEach(chunk => {
          const unsub = onSnapshot(query(collection(db, 'WASHER'), where('Dormitory_ID', 'in', chunk)), (snapshot) => {
            const updatedList: WasherData[] = [];
            const updatedIds: string[] = [];
            snapshot.forEach((d) => {
              const data = d.data() as WasherData;
              const typeInfo = data.Washer_type_ID ? washerTypeMap.get(data.Washer_type_ID) : null;
              const effectiveType = typeInfo?.Type_name || data.Washer_type || 'ฝาหน้า';
              const effectivePrice = typeInfo?.Default_price ?? data.Washer_price ?? 30;

              updatedList.push({
                ...data,
                id: d.id,
                Washer_type: effectiveType,
                Washer_price: effectivePrice,
              });
              updatedIds.push(d.id);
            });
            updatedList.sort((a, b) => String(a.Washer_name || "").localeCompare(String(b.Washer_name || "")));
            setWashers(updatedList);
            setupUsageListener(updatedIds);
          });
          unsubWashersList.push(unsub);
        });
        unsubscribeWashersCleanup = () => unsubWashersList.forEach(u => u());

        // Setup Reports Listeners for each dorm chunk
        const unsubscribeReportsList: (() => void)[] = [];
        const reportsByChunk = new Map<number, ReportData[]>();

        dormChunks.forEach((chunk, index) => {
          // ดึงรายการรายงานปัญหาของหอพักนี้
          const reportQ = query(
            collection(db, 'REPORT'), 
            where('Dormitory_ID', 'in', chunk)
          );

          const unsub = onSnapshot(reportQ, (snapshot) => {
            const chunkReports = snapshot.docs
              .map(d => ({ id: d.id, ...d.data() } as ReportData))
              .filter(d => parseReportStatus(d.Report_status) === 'pending'); // "0" หรือ "pending"

            reportsByChunk.set(index, chunkReports);

            // Aggregate all pending report chunks
            const allPendingReports = Array.from(reportsByChunk.values()).flat();
            setPendingReports(allPendingReports.length);

            const ids = new Set<string>();
            allPendingReports.forEach(data => {
              if (data.Washer_ID) ids.add(data.Washer_ID);
            });
            setBrokenWasherIds(ids);
          });
          unsubscribeReportsList.push(unsub);
        });

        unsubscribeReportsCleanup = () => unsubscribeReportsList.forEach(unsub => unsub());

      } catch (error) {
        console.error("Error fetching dashboard data:", error);
      }
    };

    let unsubscribeUsageList: (() => void)[] = [];
    const setupUsageListener = (washerIds: string[]) => {
      unsubscribeUsageList.forEach(unsub => unsub());
      unsubscribeUsageList = [];
      
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth();
      const startOfYear = new Date(currentYear, 0, 1);
      
      const chunks: string[][] = [];
      for (let i = 0; i < washerIds.length; i += 30) {
        chunks.push(washerIds.slice(i, i + 30));
      }

      const chunkResults = new Map<number, UsageHistoryData[]>();

      chunks.forEach((chunk, index) => {
        const usageRef = collection(db, 'USAGE_HISTORY');
        const q = query(
          usageRef, 
          where('Washer_ID', 'in', chunk)
        );

        const unsub = onSnapshot(q, (snapshot) => {
          const rawDocs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as UsageHistoryData));
          chunkResults.set(index, rawDocs);
          aggregateAndSetData(Array.from(chunkResults.values()).flat(), now, currentYear, currentMonth);
        }, (error) => {
          console.error(`Firebase Query Error (Chunk ${index}):`, error);
        });
        
        unsubscribeUsageList.push(unsub);
      });
    };

    const aggregateAndSetData = (allDocs: UsageHistoryData[], now: Date, currentYear: number, currentMonth: number) => {
      const newDaily = JSON.parse(JSON.stringify(initialDaily));
      const newYearly = JSON.parse(JSON.stringify(initialYearly));
      const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
      const newMonthly = Array.from({ length: daysInMonth }, (_, i) => ({ name: `${i + 1}`, revenue: 0 }));
      const customMap = new Map<string, number>();

      allDocs.forEach((data) => {
        const timestamp = data.UsageHistory_timestamp || data.created_at;
        if (!timestamp || data.UsageHistory_price === undefined) return;

        const usageDate = timestamp.toDate();
        const price = Number(data.UsageHistory_price) || 0;
        const usageYear = usageDate.getFullYear();
        const usageMonth = usageDate.getMonth();

        // รายวัน (ของวันนี้)
        if (usageDate.toDateString() === now.toDateString()) {
          const hour = usageDate.getHours();
          if (hour < 6) newDaily[0].revenue += price;
          else if (hour < 12) newDaily[1].revenue += price;
          else if (hour < 18) newDaily[2].revenue += price;
          else newDaily[3].revenue += price;
        }

        // รายเดือน (ของเดือนนี้)
        if (usageMonth === currentMonth && usageYear === currentYear) {
          newMonthly[usageDate.getDate() - 1].revenue += price;
        }

        // รายปี (ของปีนี้)
        if (usageYear === currentYear) {
          newYearly[usageMonth].revenue += price;
        }

        // ช่วงเวลาที่กำหนด (Custom Range)
        if (startDate && endDate) {
          const start = new Date(startDate);
          start.setHours(0, 0, 0, 0);
          const end = new Date(endDate);
          end.setHours(23, 59, 59, 999);

          if (usageDate >= start && usageDate <= end) {
            const dateStr = usageDate.toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit' });
            customMap.set(dateStr, (customMap.get(dateStr) || 0) + price);
          }
        }
      });

      setDailyData(newDaily);
      setMonthlyData(newMonthly);
      setYearlyData(newYearly);

      if (startDate && endDate) {
        const sortedCustom = Array.from(customMap.entries())
          .map(([name, revenue]) => ({ name, revenue }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setCustomData(sortedCustom);
      }
    };

    fetchData();

    return () => {
      unsubscribeUsageList.forEach(unsub => unsub());
      if (unsubscribeWashersCleanup) unsubscribeWashersCleanup();
      if (unsubscribeReportsCleanup) unsubscribeReportsCleanup();
    };
  }, [ownerData?.id, startDate, endDate]);

  useEffect(() => {
    const total = washers.length;
    let available = 0;
    washers.forEach(w => {
      const statusKey = parseWasherStatus(w.Washer_status);
      if (statusKey === 'ready' && !brokenWasherIds.has(w.id)) {
        available++;
      }
    });
    setWasherStatus({ available, total });

    if (selectedWasher) {
      const updated = washers.find(w => w.id === selectedWasher.id);
      if (updated && updated.Washer_status !== selectedWasher.Washer_status) {
        setSelectedWasher(updated);
      }
    }
  }, [washers, brokenWasherIds, selectedWasher]);

  const toggleStatus = async (washer: WasherData) => {
    const isReportedBroken = brokenWasherIds.has(washer.id);
    const currentParsed = isReportedBroken ? 'maintenance' : parseWasherStatus(washer.Washer_status);
    if (currentParsed === 'busy') {
      alert("ไม่สามารถปิดปรับปรุงได้ขณะเครื่องกำลังทำงาน");
      return;
    }
    // ถ้าปิดปรับปรุงอยู่ ("2" หรือมีปัญหาแจ้งซ่อม) -> ให้เปิดใช้งาน ("0")
    // ถ้าสถานะอื่น ("0") -> ให้ปิดปรับปรุง ("2")
    const newDbStatus = currentParsed === 'maintenance' ? '0' : '2';
    const confirmMsg = newDbStatus === '2' 
      ? `คุณต้องการปิดปรับปรุง ${washer.Washer_name} ใช่หรือไม่?`
      : `คุณต้องการเปิดใช้งาน ${washer.Washer_name} ใช่หรือไม่?`;

    if (window.confirm(confirmMsg)) {
      try {
        await updateDoc(doc(db, 'WASHER', washer.id), {
          Washer_status: newDbStatus
        });
      } catch (error) {
        console.error("Error updating status:", error);
        alert("ไม่สามารถอัปเดตสถานะได้");
      }
    }
  };

  const currentChartData = 
    timeMode === 'daily' ? dailyData : 
    timeMode === 'monthly' ? monthlyData : 
    timeMode === 'yearly' ? yearlyData : 
    customData;

  const todayTotalRevenue = dailyData.reduce((sum, item) => sum + item.revenue, 0);

  return (
    <div className="dashboard-wrapper">
      {/* Stats Cards Row */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-header">
            <span className="stat-title">รายได้วันนี้</span>
            <div className="stat-icon icon-revenue">
              <i className="fa-solid fa-baht-sign"></i>
            </div>
          </div>
          <p className="stat-value">฿ {todayTotalRevenue.toLocaleString()}</p>
          <div className="stat-footer">
            <span style={{color: '#10b981'}}><i className="fa-solid fa-arrow-up"></i> รายได้ประจำวัน</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-header">
            <span className="stat-title">จำนวนเครื่องที่ว่างทั้งหมด</span>
            <div className="stat-icon icon-status">
              <i className="fa-solid fa-soap"></i>
            </div>
          </div>
          <p className="stat-value">{washerStatus.available} / {washerStatus.total}</p>
          <div className="stat-footer">
            <span>เครื่องที่พร้อมใช้งานขณะนี้</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-header">
            <span className="stat-title">การแจ้งปัญหา</span>
            <div className="stat-icon icon-reports">
              <i className="fa-solid fa-circle-exclamation"></i>
            </div>
          </div>
          <p className="stat-value">{pendingReports}</p>
          <div className="stat-footer">
            <span style={{color: pendingReports > 0 ? '#ef4444' : '#64748b'}}>
              {pendingReports > 0 ? 'ต้องได้รับการแก้ไขด่วน' : 'ไม่มีปัญหาที่ค้างอยู่'}
            </span>
          </div>
        </div>
      </div>

      <div className="content-grid">
        {/* Chart Section */}
        <div className="chart-card-new">
          <div className="chart-header" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
              <h2 style={{fontSize: '18px', fontWeight: '700', color: '#1e293b', margin: 0}}>สถิติรายได้</h2>
              <div className="chart-tabs">
                <button className={`tab-btn ${timeMode === 'daily' ? 'active' : ''}`} onClick={() => setTimeMode('daily')}>รายวัน</button>
                <button className={`tab-btn ${timeMode === 'monthly' ? 'active' : ''}`} onClick={() => setTimeMode('monthly')}>เดือน</button>
                <button className={`tab-btn ${timeMode === 'yearly' ? 'active' : ''}`} onClick={() => setTimeMode('yearly')}>ปี</button>
                <button className={`tab-btn ${timeMode === 'custom' ? 'active' : ''}`} onClick={() => setTimeMode('custom')}>ระบุช่วงเวลา</button>
              </div>
            </div>
            
            {timeMode === 'custom' && (
              <div className="date-picker-group" style={{ display: 'flex', gap: '8px', alignItems: 'center', width: '100%', backgroundColor: '#f8fafc', padding: '12px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <label style={{ fontSize: '13px', fontWeight: '700', color: '#1e293b' }}>เริ่ม:</label>
                  <input 
                    type="date" 
                    value={startDate} 
                    onChange={(e) => setStartDate(e.target.value)}
                    style={{ border: '1px solid #94a3b8', borderRadius: '6px', padding: '4px 8px', fontSize: '13px', color: '#0f172a', fontWeight: '600' }}
                  />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <label style={{ fontSize: '13px', fontWeight: '700', color: '#1e293b' }}>ถึง:</label>
                  <input 
                    type="date" 
                    value={endDate} 
                    onChange={(e) => setEndDate(e.target.value)}
                    style={{ border: '1px solid #94a3b8', borderRadius: '6px', padding: '4px 8px', fontSize: '13px', color: '#0f172a', fontWeight: '600' }}
                  />
                </div>
              </div>
            )}
          </div>
          
          <div className="chart-container-inner" style={{ minHeight: '350px' }}>
            <ResponsiveContainer width="100%" height="100%">
            <BarChart data={currentChartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.8} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.1} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis 
                  dataKey="name" 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{ fill: '#334155', fontSize: 12, fontWeight: '600' }} 
                  dy={10}
                />
                <YAxis 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{ fill: '#334155', fontSize: 12, fontWeight: '600' }}
                  width={50}
                  tickFormatter={(value) => value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value}
                />
                <Tooltip 
                  cursor={{ fill: '#f1f5f9' }}
                  contentStyle={{ 
                    borderRadius: '12px', 
                    border: '1px solid #e2e8f0', 
                    boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)',
                    backgroundColor: 'rgba(255, 255, 255, 0.98)',
                    padding: '12px'
                  }}
                  itemStyle={{ color: '#0f172a', fontWeight: 'bold' }}
                  labelStyle={{ color: '#1e293b', marginBottom: '4px', fontWeight: 'bold' }}
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  formatter={(value: any) => [`฿ ${Number(value || 0).toLocaleString()}`, 'รายได้']}
                />
                <Bar 
                  dataKey="revenue" 
                  fill="url(#colorRev)" 
                  radius={[6, 6, 0, 0]} 
                  barSize={32}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Washer Status Grid Section */}
        <div className="washers-card">
          <div className="washers-header">
            <h2>สถานะเครื่องซักผ้ารวม</h2>
          </div>
          <div className="washers-grid">
            {washers.map((washer, index) => {
              const isReportedBroken = brokenWasherIds.has(washer.id);
              const statusKey = isReportedBroken ? 'maintenance' : parseWasherStatus(washer.Washer_status);

              return (
                <div 
                  key={washer.id} 
                  className="washer-item-new" 
                  onClick={() => setSelectedWasher(washer)}
                  style={{ cursor: 'pointer' }}
                >
                  <div className={`status-bar status-bar-${statusKey}`}></div>
                  <div className="washer-icon-wrapper">
                    <svg 
                      width="32" 
                      height="32" 
                      viewBox="0 0 24 24" 
                      fill="none" 
                      stroke="currentColor" 
                      strokeWidth="2" 
                      strokeLinecap="round" 
                      strokeLinejoin="round"
                      style={{ color: '#475569' }}
                    >
                      <rect x="4" y="2" width="16" height="20" rx="2" />
                      <path d="M4 7h16" />
                      <circle cx="12" cy="14" r="4" />
                      <circle cx="12" cy="14" r="1" />
                      <path d="M16 4h.01" />
                      <path d="M18 4h.01" />
                    </svg>
                  </div>
                  <p className="washer-label-new">{washer.Washer_name || index + 1}</p>
                </div>
              );
            })}
            {washers.length === 0 && (
              <div style={{gridColumn: '1/-1', textAlign: 'center', padding: '40px', color: '#64748b'}}>
                ไม่มีข้อมูลเครื่องซักผ้า
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Washer Detail Modal */}
      {selectedWasher && (() => {
        const currentWasher = washers.find(w => w.id === selectedWasher.id) || selectedWasher;
        const isReportedBroken = brokenWasherIds.has(currentWasher.id);
        const modalStatusKey = isReportedBroken ? 'maintenance' : parseWasherStatus(currentWasher.Washer_status);
        const isMaintenance = modalStatusKey === 'maintenance';
        const isBusy = modalStatusKey === 'busy';

        return (
          <div className="washer-modal-overlay" onClick={() => setSelectedWasher(null)}>
            <div className="washer-modal-content" onClick={(e) => e.stopPropagation()}>
              <div className="washer-modal-header">
                <h3 className="washer-modal-title">
                  <i className="fa-solid fa-soap" style={{ color: '#3b82f6' }}></i>
                  {currentWasher.Washer_name || 'เครื่องซักผ้า'}
                </h3>
                <button 
                  className="washer-modal-close"
                  onClick={() => setSelectedWasher(null)}
                  title="ปิด"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <div className="washer-modal-body">
                <div className="washer-modal-specs">
                  <div className="washer-modal-spec-item">
                    <span className="washer-modal-spec-label">หอพัก</span>
                    <span className="washer-modal-spec-value">{dormNames.get(currentWasher.Dormitory_ID) || 'ไม่ระบุ'}</span>
                  </div>
                  <div className="washer-modal-spec-item">
                    <span className="washer-modal-spec-label">ประเภท</span>
                    <span className="washer-modal-spec-value">{currentWasher.Washer_type || 'ฝาหน้า'}</span>
                  </div>
                  <div className="washer-modal-spec-item">
                    <span className="washer-modal-spec-label">ราคาเริ่มต้น</span>
                    <span className="washer-modal-spec-value">฿ {currentWasher.Washer_price ?? 30}</span>
                  </div>
                  <div className="washer-modal-spec-item">
                    <span className="washer-modal-spec-label">สถานะ</span>
                    <span className={`status-pill ${modalStatusKey}`}>
                      {formatWasherStatusLabel(isReportedBroken ? '2' : currentWasher.Washer_status)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="washer-modal-footer">
                <button 
                  className={`washer-modal-btn ${isMaintenance ? 'washer-modal-btn-open' : 'washer-modal-btn-maint'}`}
                  onClick={() => toggleStatus(currentWasher)}
                  disabled={isBusy}
                  title={isBusy ? "ไม่สามารถปิดปรับปรุงได้ขณะเครื่องกำลังทำงาน" : ""}
                >
                  <i className={`fa-solid ${isMaintenance ? 'fa-play' : 'fa-wrench'}`}></i>
                  <span>{isMaintenance ? 'เปิดใช้งาน' : 'ปิดปรับปรุง'}</span>
                </button>
                <button 
                  className="washer-modal-btn washer-modal-btn-close"
                  onClick={() => setSelectedWasher(null)}
                >
                  ปิด
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

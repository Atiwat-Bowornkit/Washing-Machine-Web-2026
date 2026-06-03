'use client';

import React, { useState, useEffect } from 'react';
import '@/components/styles/dashboard.css';
import '@/components/styles/washer_info.css';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';

import { collection, onSnapshot, query, where, getDocs, doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/services/AuthContext';

const initialDaily = [
  { name: '00:00-06:00', revenue: 0 }, { name: '06:00-12:00', revenue: 0 }, 
  { name: '12:00-18:00', revenue: 0 }, { name: '18:00-23:59', revenue: 0 }
];

const initialYearly = [
  { name: 'ม.ค.', revenue: 0 }, { name: 'ก.พ.', revenue: 0 }, { name: 'มี.ค.', revenue: 0 }, 
  { name: 'เม.ย.', revenue: 0 }, { name: 'พ.ค.', revenue: 0 }, { name: 'มิ.ย.', revenue: 0 },
  { name: 'ก.ค.', revenue: 0 }, { name: 'ส.ค.', revenue: 0 }, { name: 'ก.ย.', revenue: 0 },
  { name: 'ต.ค.', revenue: 0 }, { name: 'พ.ย.', revenue: 0 }, { name: 'ธ.ค.', revenue: 0 }
];

export default function DashboardPage() {
  const { ownerData } = useAuth();
  const [timeMode, setTimeMode] = useState('monthly');
  const [dailyData, setDailyData] = useState(initialDaily);
  
  // Initialize monthlyData with current month's dates
  const [monthlyData, setMonthlyData] = useState<any[]>(() => {
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return Array.from({ length: daysInMonth }, (_, i) => ({ name: `${i + 1}`, revenue: 0 }));
  });
  
  const [yearlyData, setYearlyData] = useState(initialYearly);
  const [customData, setCustomData] = useState<any[]>([]);
  
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [washerStatus, setWasherStatus] = useState({ available: 0, total: 0 });
  const [washers, setWashers] = useState<any[]>([]); 
  const [pendingReports, setPendingReports] = useState(0);
  const [brokenWasherIds, setBrokenWasherIds] = useState<Set<string>>(new Set());
  const [dormNames, setDormNames] = useState<Map<string, string>>(new Map());
  const [selectedWasher, setSelectedWasher] = useState<any | null>(null);

  useEffect(() => {
    if (!ownerData?.id) return;

    let unsubscribeWashersCleanup: () => void;
    let unsubscribeReportsCleanup: () => void;

    const fetchData = async () => {
      try {
        const dormsQ = query(collection(db, 'DORMITORY'), where('Owner_ID', '==', ownerData.id));
        const dormsSnapshot = await getDocs(dormsQ);
        const dormIds = dormsSnapshot.docs.map(doc => doc.id);

        const namesMap = new Map();
        dormsSnapshot.docs.forEach(d => namesMap.set(d.id, d.data().Dormitory_name));
        setDormNames(namesMap);

        if (dormIds.length === 0) {
          setWasherStatus({ available: 0, total: 0 });
          setWashers([]);
          setPendingReports(0);
          return;
        }

        // Fetch Washer IDs to filter USAGE_HISTORY
        const washerQ = query(collection(db, 'WASHER'), where('Dormitory_ID', 'in', dormIds));
        
        // Subscribe to washers for real-time status updates
        unsubscribeWashersCleanup = onSnapshot(washerQ, (snapshot) => {
          const washerList: any[] = [];
          const currentWasherIds: string[] = [];
          snapshot.forEach((doc) => {
            washerList.push({ id: doc.id, ...doc.data() });
            currentWasherIds.push(doc.id);
          });
          washerList.sort((a, b) => String(a.Washer_name || "").localeCompare(String(b.Washer_name || "")));
          setWashers(washerList);

          // Setup Usage History listener after we have washer IDs
          if (currentWasherIds.length > 0) {
            setupUsageListener(currentWasherIds);
          }
        });

        const reportQ = query(
          collection(db, 'REPORT'), 
          where('Dormitory_ID', 'in', dormIds),
          where('Report_status', '==', 'pending')
        );
        unsubscribeReportsCleanup = onSnapshot(reportQ, (snapshot) => {
          setPendingReports(snapshot.size);
          const ids = new Set<string>();
          snapshot.forEach(doc => {
            const data = doc.data();
            if (data.Washer_ID) ids.add(data.Washer_ID);
          });
          setBrokenWasherIds(ids);
        });

      } catch (error) {
        console.error("Error fetching dashboard data:", error);
      }
    };

    let unsubscribeUsage: () => void;
    const setupUsageListener = (washerIds: string[]) => {
      if (unsubscribeUsage) unsubscribeUsage();
      
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth();
      const startOfYear = new Date(currentYear, 0, 1);
      
      // Limit to 30 washers due to Firestore 'in' query limitation
      const limitedWasherIds = washerIds.slice(0, 30);
      const usageRef = collection(db, 'USAGE_HISTORY');
      const q = query(
        usageRef, 
        where('Washer_ID', 'in', limitedWasherIds),
        where('UsageHistory_timestamp', '>=', startOfYear)
      );

      unsubscribeUsage = onSnapshot(q, (snapshot) => {
        console.log(`Usage History Update: received ${snapshot.size} documents`);
        
        const newDaily = JSON.parse(JSON.stringify(initialDaily));
        const newYearly = JSON.parse(JSON.stringify(initialYearly));
        const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
        const newMonthly = Array.from({ length: daysInMonth }, (_, i) => ({ name: `${i + 1}`, revenue: 0 }));
        
        const customMap = new Map();

        snapshot.forEach((doc) => {
          const data = doc.data();
          // Debugging individual document
          if (!data.UsageHistory_timestamp || data.UsageHistory_price === undefined) {
            console.warn("Document missing fields:", doc.id, data);
            return;
          }

          const usageDate = data.UsageHistory_timestamp.toDate();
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

        console.log("Calculated Monthly Revenue Sum:", newMonthly.reduce((a, b) => a + b.revenue, 0));
        
        setDailyData(newDaily);
        setMonthlyData(newMonthly);
        setYearlyData(newYearly);

        if (startDate && endDate) {
          const sortedCustom = Array.from(customMap.entries())
            .map(([name, revenue]) => ({ name, revenue }))
            .sort((a, b) => a.name.localeCompare(b.name));
          setCustomData(sortedCustom);
        }
      }, (error) => {
        console.error("Firebase Query Error (Usage History):", error);
        if (error.message.includes("composite index")) {
          console.warn("Please click the link above in the console to create the required Firestore index.");
        }
      });
    };

    fetchData();

    return () => {
      if (unsubscribeUsage) unsubscribeUsage();
      if (unsubscribeWashersCleanup) unsubscribeWashersCleanup();
      if (unsubscribeReportsCleanup) unsubscribeReportsCleanup();
    };
  }, [ownerData?.id, startDate, endDate]);

  useEffect(() => {
    let total = washers.length;
    let available = 0;
    washers.forEach(w => {
        if (w.Washer_status === 'ready' && !brokenWasherIds.has(w.id)) {
            available++;
        }
    });
    setWasherStatus({ available, total });

    // Update selectedWasher if it changes in real-time
    if (selectedWasher) {
      const updated = washers.find(w => w.id === selectedWasher.id);
      if (updated) setSelectedWasher(updated);
    }
  }, [washers, brokenWasherIds, selectedWasher?.id]);

  const toggleStatus = async (washer: any) => {
    const newStatus = washer.Washer_status === 'ready' ? 'maintenance' : 'ready';
    const confirmMsg = newStatus === 'maintenance' 
      ? `คุณต้องการปิดปรับปรุง ${washer.Washer_name} ใช่หรือไม่?`
      : `คุณต้องการเปิดใช้งาน ${washer.Washer_name} ใช่หรือไม่?`;

    if (window.confirm(confirmMsg)) {
      try {
        await updateDoc(doc(db, 'WASHER', washer.id), {
          Washer_status: newStatus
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
            <span className="stat-title">สถานะเครื่องรวม</span>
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
                  formatter={(value: any) => [`฿ ${Number(value).toLocaleString()}`, 'รายได้']}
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
            <h2>สถานะรายเครื่อง</h2>
          </div>
          <div className="washers-grid">
            {washers.map((washer, index) => {
              const isReportedBroken = brokenWasherIds.has(washer.id);
              const status = isReportedBroken ? 'maintenance' : 
                            (washer.Washer_status === 'ready' ? 'ready' : 
                             washer.Washer_status === 'busy' ? 'busy' : 'maintenance');

              return (
                <div 
                  key={washer.id} 
                  className="washer-item-new" 
                  onClick={() => setSelectedWasher(washer)}
                  style={{ cursor: 'pointer' }}
                >
                  <div className={`status-indicator indicator-${status}`}></div>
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
      {selectedWasher && (
        <div className="modal-overlay" onClick={() => setSelectedWasher(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '400px', padding: '0', overflow: 'hidden' }}>
            <div className="washer-detail-card" style={{ margin: '0', boxShadow: 'none', border: 'none' }}>
              <div className="washer-card-header">
                <div className="washer-name-group">
                  <h3>{selectedWasher.Washer_name || 'เครื่องซักผ้า'}</h3>
                </div>
                <button 
                  onClick={() => setSelectedWasher(null)}
                  style={{ background: 'none', border: 'none', fontSize: '20px', color: '#94a3b8', cursor: 'pointer' }}
                >×</button>
              </div>

              <div className="washer-specs">
                <div className="spec-item">
                  <span className="spec-label">หอพัก</span>
                  <span className="spec-value">{dormNames.get(selectedWasher.Dormitory_ID) || 'ไม่ระบุ'}</span>
                </div>
                <div className="spec-item">
                  <span className="spec-label">ประเภท</span>
                  <span className="spec-value">{selectedWasher.Washer_type || 'ฝาหน้า'}</span>
                </div>
                <div className="spec-item">
                  <span className="spec-label">ราคาเริ่มต้น</span>
                  <span className="spec-value">฿ {selectedWasher.Washer_price || '0'}</span>
                </div>
                <div className="spec-item">
                  <span className="spec-label">สถานะ</span>
                  <span className={`status-pill ${selectedWasher.Washer_status}`} style={{ display: 'inline-block', width: 'fit-content' }}>
                    {selectedWasher.Washer_status === 'ready' ? 'พร้อมใช้งาน' : 
                     selectedWasher.Washer_status === 'busy' ? 'กำลังทำงาน' : 
                     selectedWasher.Washer_status === 'offline' ? 'ออฟไลน์' : 'ปิดปรับปรุง'}
                  </span>
                </div>
              </div>

              <div className="washer-actions">
                <button 
                  className="action-btn btn-secondary"
                  onClick={() => toggleStatus(selectedWasher)}
                >
                  <i className={`fa-solid ${selectedWasher.Washer_status === 'maintenance' ? 'fa-play' : 'fa-wrench'}`}></i>
                  {selectedWasher.Washer_status === 'maintenance' ? 'เปิดใช้งาน' : 'ปิดปรับปรุง'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

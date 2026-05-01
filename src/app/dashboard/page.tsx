'use client';

import React, { useState, useEffect } from 'react';
import '@/components/styles/dashboard.css';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';

import { collection, onSnapshot, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { useAuth } from '@/services/AuthContext';

const initialDaily = [
  { name: '00:00-06:00', revenue: 0 }, { name: '06:00-12:00', revenue: 0 }, 
  { name: '12:00-18:00', revenue: 0 }, { name: '18:00-23:59', revenue: 0 }
];

const initialWeekly = [
  { name: 'อา.', revenue: 0 }, { name: 'จ.', revenue: 0 }, { name: 'อ.', revenue: 0 }, 
  { name: 'พ.', revenue: 0 }, { name: 'พฤ.', revenue: 0 }, { name: 'ศ.', revenue: 0 }, { name: 'ส.', revenue: 0 }
];

export default function DashboardPage() {
  const { ownerData } = useAuth();
  const [timeMode, setTimeMode] = useState('weekly');
  const [dailyData, setDailyData] = useState(initialDaily);
  const [weeklyData, setWeeklyData] = useState(initialWeekly);
  const [monthlyData, setMonthlyData] = useState(() => {
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return Array.from({ length: daysInMonth }, (_, i) => ({ name: `${i + 1}`, revenue: 0 }));
  });

  const [washerStatus, setWasherStatus] = useState({ available: 0, total: 0 });
  const [washers, setWashers] = useState<any[]>([]); 
  const [pendingReports, setPendingReports] = useState(0);
  const [brokenWasherIds, setBrokenWasherIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!ownerData?.id) return;

    let unsubscribeWashersCleanup: () => void;
    let unsubscribeReportsCleanup: () => void;

    const fetchData = async () => {
      try {
        const dormsQ = query(collection(db, 'DORMITORY'), where('Owner_ID', '==', ownerData.id));
        const dormsSnapshot = await getDocs(dormsQ);
        const dormIds = dormsSnapshot.docs.map(doc => doc.id);

        if (dormIds.length === 0) {
          setWasherStatus({ available: 0, total: 0 });
          setWashers([]);
          setPendingReports(0);
          return;
        }

        const reportQ = query(
          collection(db, 'REPORT'), 
          where('Dormitory_ID', 'in', dormIds),
          where('Report_status', '==', 'รอการแก้ไข')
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

        const washerQ = query(collection(db, 'WASHER'), where('Dormitory_ID', 'in', dormIds));
        unsubscribeWashersCleanup = onSnapshot(washerQ, (snapshot) => {
          const washerList: any[] = [];
          snapshot.forEach((doc) => {
            washerList.push({ id: doc.id, ...doc.data() });
          });
          washerList.sort((a, b) => String(a.Washer_name || "").localeCompare(String(b.Washer_name || "")));
          setWashers(washerList);
        });

      } catch (error) {
        console.error("Error fetching dashboard data:", error);
      }
    };

    fetchData();

    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();
    const startOfMonth = new Date(currentYear, currentMonth, 1);
    
    const usageRef = collection(db, 'USAGE_HISTORY');
    const q = query(usageRef, where('UsageHistory_timestamp', '>=', startOfMonth));

    const unsubscribeUsage = onSnapshot(q, (snapshot) => {
      const newDaily = JSON.parse(JSON.stringify(initialDaily));
      const newWeekly = JSON.parse(JSON.stringify(initialWeekly));
      const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
      const newMonthly = Array.from({ length: daysInMonth }, (_, i) => ({ name: `${i + 1}`, revenue: 0 }));

      snapshot.forEach((doc) => {
        const data = doc.data();
        if (!data.UsageHistory_timestamp || !data.UsageHistory_price) return;
        const usageDate = data.UsageHistory_timestamp.toDate();
        const price = Number(data.UsageHistory_price) || 0;
        if (usageDate.toDateString() === now.toDateString()) {
          const hour = usageDate.getHours();
          if (hour < 6) newDaily[0].revenue += price;
          else if (hour < 12) newDaily[1].revenue += price;
          else if (hour < 18) newDaily[2].revenue += price;
          else newDaily[3].revenue += price;
        }
        const startOfWeek = new Date(now);
        startOfWeek.setDate(now.getDate() - now.getDay());
        startOfWeek.setHours(0, 0, 0, 0);
        if (usageDate >= startOfWeek) {
          newWeekly[usageDate.getDay()].revenue += price;
        }
        if (usageDate.getMonth() === currentMonth && usageDate.getFullYear() === currentYear) {
          newMonthly[usageDate.getDate() - 1].revenue += price;
        }
      });
      setDailyData(newDaily);
      setWeeklyData(newWeekly);
      setMonthlyData(newMonthly);
    });

    return () => {
      unsubscribeUsage();
      if (unsubscribeWashersCleanup) unsubscribeWashersCleanup();
      if (unsubscribeReportsCleanup) unsubscribeReportsCleanup();
    };
  }, [ownerData?.id]);

  useEffect(() => {
    let total = washers.length;
    let available = 0;
    washers.forEach(w => {
        if (w.Washer_status === 'ready' && !brokenWasherIds.has(w.id)) {
            available++;
        }
    });
    setWasherStatus({ available, total });
  }, [washers, brokenWasherIds]);

  const currentChartData = timeMode === 'daily' ? dailyData : timeMode === 'weekly' ? weeklyData : monthlyData;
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
          <div className="chart-header">
            <h2 style={{fontSize: '18px', fontWeight: '700', color: '#1e293b', margin: 0}}>สถิติรายได้</h2>
            <div className="chart-tabs">
              <button className={`tab-btn ${timeMode === 'daily' ? 'active' : ''}`} onClick={() => setTimeMode('daily')}>รายวัน</button>
              <button className={`tab-btn ${timeMode === 'weekly' ? 'active' : ''}`} onClick={() => setTimeMode('weekly')}>สัปดาห์</button>
              <button className={`tab-btn ${timeMode === 'monthly' ? 'active' : ''}`} onClick={() => setTimeMode('monthly')}>เดือน</button>
            </div>
          </div>
          
          <div style={{ width: '100%', height: '100%', flexGrow: 1 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={currentChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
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
                  tick={{ fill: '#64748b', fontSize: 12 }} 
                  dy={10}
                />
                <YAxis 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{ fill: '#64748b', fontSize: 12 }} 
                />
                <Tooltip 
                  cursor={{ fill: '#f8fafc' }}
                  contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)' }}
                  formatter={(value: number) => [`฿ ${value.toLocaleString()}`, 'รายได้']}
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
                <div key={washer.id} className="washer-item-new">
                  <div className={`status-indicator indicator-${status}`}></div>
                  <div className="washer-icon-wrapper">
                    <i className="fa-solid fa-vest"></i> {/* Fallback washer-like icon */}
                    {/* หรือถ้าอยากใช้ภาพจริงๆ สามารถใช้ img ได้ครับ */}
                  </div>
                  <p className="washer-label-new">เครื่องที่ {washer.Washer_name || index + 1}</p>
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
    </div>
  );
}

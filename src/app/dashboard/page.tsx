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

        // 1. ติดตาม REPORT เพื่อหาเครื่องที่แจ้งเสีย (Real-time)
        const reportQ = query(
          collection(db, 'REPORT'), 
          where('Dormitory_ID', 'in', dormIds),
          where('Report_status', '==', 'รอการแก้ไข')
        );
        unsubscribeReportsCleanup = onSnapshot(reportQ, (snapshot) => {
          setPendingReports(snapshot.size);
          // เก็บ Washer_ID ของเครื่องที่มีปัญหาค้างอยู่
          const ids = new Set<string>();
          snapshot.forEach(doc => {
            const data = doc.data();
            if (data.Washer_ID) ids.add(data.Washer_ID);
          });
          setBrokenWasherIds(ids);
        });

        // 2. ติดตามสถานะเครื่องซักผ้า Real-time (รอ brokenWasherIds อัปเดตผ่าน snapshot ด้านบน)
        const washerQ = query(collection(db, 'WASHER'), where('Dormitory_ID', 'in', dormIds));
        unsubscribeWashersCleanup = onSnapshot(washerQ, (snapshot) => {
          const washerList: any[] = [];
          snapshot.forEach((doc) => {
            washerList.push({ id: doc.id, ...doc.data() });
          });
          washerList.sort((a, b) => (a.Washer_name || "").localeCompare(b.Washer_name || ""));
          setWashers(washerList);
        });

      } catch (error) {
        console.error("Error fetching dashboard data:", error);
      }
    };

    fetchData();

    // 3. ดึงข้อมูลรายได้ USAGE_HISTORY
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

  // คำนวณสถานะเครื่องรวมแบบ "Report-Aware"
  useEffect(() => {
    let total = washers.length;
    let available = 0;
    washers.forEach(w => {
        // เครื่องที่ว่าง คือเครื่องที่สถานะเป็น ready และไม่มี Report ค้างอยู่
        if (w.Washer_status === 'ready' && !brokenWasherIds.has(w.id)) {
            available++;
        }
    });
    setWasherStatus({ available, total });
  }, [washers, brokenWasherIds]);

  const currentChartData = timeMode === 'daily' ? dailyData : timeMode === 'weekly' ? weeklyData : monthlyData;
  const todayTotalRevenue = dailyData.reduce((sum, item) => sum + item.revenue, 0);

  return (
    <div>
      <div className="isr-container">
        <div className="top-box left-box">
          <h1>รายได้วันนี้</h1>
          <p>฿ {todayTotalRevenue.toLocaleString()}</p>
        </div>
        <div className="top-box mid-box">
          <h1>สถานะเครื่องรวม</h1>
          <p>{washerStatus.available} / {washerStatus.total}</p>
        </div>
        <div className="top-box right-box">
          <h1>Report คงเหลือ</h1>
          <p>{pendingReports} รายการ</p>
        </div>
      </div>

      <div style={{display:'flex'}}>
        <div className="chart-container">
          <div className="list-container">
            <button className={timeMode === 'daily' ? 'active' : ''} onClick={() => setTimeMode('daily')}>รายวัน</button>
            <button className={timeMode === 'weekly' ? 'active' : ''} onClick={() => setTimeMode('weekly')}>รายสัปดาห์</button>
            <button className={timeMode === 'monthly' ? 'active' : ''} onClick={() => setTimeMode('monthly')}>รายเดือน</button>
          </div>
          <div className="chart-card">
            <div className="chart-title" style={{ color: 'black' }}>รายได้ (บาท)</div>
            <div style={{ width: '100%', height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={currentChartData} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
                  <defs>
                    <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.9} />
                      <stop offset="95%" stopColor="#60a5fa" stopOpacity={0.6} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis 
                    dataKey="name" 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fill: '#64748b', fontSize: 14, fontWeight: 500 }} 
                    dy={10}
                  />
                  <YAxis 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fill: '#64748b', fontSize: 13 }} 
                    dx={-10}
                  />
                  <Tooltip 
                    cursor={{ fill: '#f1f5f9', opacity: 0.5 }}
                    contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 15px rgba(0,0,0,0.1)' }}
                    formatter={(value: number) => [`฿ ${value.toLocaleString()}`, <span style={{ color: 'black' }}>รายได้</span>]}
                    labelStyle={{ color: '#1e293b', fontWeight: 'bold', marginBottom: '4px' }}
                  />
                  <Bar 
                    dataKey="revenue" 
                    fill="url(#colorRevenue)" 
                    radius={[6, 6, 0, 0]} 
                    barSize={40}
                    animationDuration={1500}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className='sws_container'>
          <h2 className="sws-title">สถานะรายเครื่อง</h2>
          <div className="sws-grid">
            {washers.map((washer, index) => {
              // ตรวจสอบว่าเครื่องนี้มี Report ค้างอยู่หรือไม่
              const isReportedBroken = brokenWasherIds.has(washer.id);
              // กำหนดสี: ถ้ามี Report ให้เป็นสีดำ (maintenance) ทันที
              const statusClass = isReportedBroken ? 'maintenance' : 
                                 (washer.Washer_status === 'ready' ? 'ready' : 
                                  washer.Washer_status === 'busy' ? 'busy' : 'maintenance');

              return (
                <div key={washer.id} className="sws-item">
                  <div className={`sws-box ${statusClass}`}></div>
                  <p className="sws-label">เครื่องที่ {washer.Washer_name || index + 1}</p>
                </div>
              );
            })}
            {washers.length === 0 && <p style={{color: 'gray', gridColumn: 'span 4', textAlign: 'center'}}>ไม่มีข้อมูลเครื่องซักผ้า</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

'use client';

import React, { useState, useEffect, useMemo } from 'react';
import '@/components/styles/dashboard.css';
import '@/components/styles/washer_info.css';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';

import { doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useOwnerData } from '@/services/OwnerDataContext';
import { WasherData, UsageHistoryData, parseWasherStatus, parseReportStatus, formatWasherStatusLabel, READY, BUSY, MAINTENANCE, OFFLINE, washerStatusOf } from '@/types/database';
import { setMaintenance } from '@/lib/dormitoryUtils';

type AnalyticsPeriod = 'today' | '7days' | 'month' | 'year' | 'custom';

interface AnalyticsPoint {
  name: string;
  revenue: number;
  usage: number;
  energy: number;
  water: number;
}

// ตัวช่วยแปลงและดึงวันที่จาก UsageHistoryData
const getUsageDate = (item: UsageHistoryData): Date | null => {
  const ts = item.created_at || item.UsageHistory_timestamp;
  if (!ts) return null;
  if (typeof (ts as any).toDate === 'function') return (ts as any).toDate();
  if (ts instanceof Date) return ts;
  const d = new Date(ts as any);
  return isNaN(d.getTime()) ? null : d;
};

// ตัวช่วยคำนวณพลังงานไฟฟ้า (kWh) จาก Wh จริง (ถ้าไม่มีค่าเซนเซอร์ให้คืนค่า 0)
const getUsageEnergy = (item: UsageHistoryData): number => {
  if (typeof item.energy_Wh === 'number' && !isNaN(item.energy_Wh) && item.energy_Wh > 0) {
    return Number((item.energy_Wh / 1000).toFixed(2));
  }
  return 0;
};

// ตัวช่วยคำนวณปริมาณน้ำ (ลิตร) จาก total_water_L จริง (ถ้าไม่มีค่าเซนเซอร์ให้คืนค่า 0)
const getUsageWater = (item: UsageHistoryData): number => {
  if (typeof item.total_water_L === 'number' && !isNaN(item.total_water_L) && item.total_water_L > 0) {
    return item.total_water_L;
  }
  return 0;
};

const hasSensorData = (item: UsageHistoryData): boolean => {
  return (typeof item.energy_Wh === 'number' && !isNaN(item.energy_Wh) && item.energy_Wh > 0) ||
         (typeof item.total_water_L === 'number' && !isNaN(item.total_water_L) && item.total_water_L > 0);
};

export default function DashboardPage() {
  const {
    washers,
    pendingReportCount: pendingReports,
    reports: allReports,
    usageHistory,
    brokenWasherIds,
    dormNames,
  } = useOwnerData();
  const [selectedWasher, setSelectedWasher] = useState<WasherData | null>(null);
  const [selectedDormFilter, setSelectedDormFilter] = useState('');
  const [selectedWasherFilter, setSelectedWasherFilter] = useState('');
  const [analyticsPeriod, setAnalyticsPeriod] = useState<AnalyticsPeriod>('7days');
  const [analyticsStartDate, setAnalyticsStartDate] = useState('');
  const [analyticsEndDate, setAnalyticsEndDate] = useState('');

  useEffect(() => {
    setSelectedWasherFilter('');
  }, [selectedDormFilter]);

  useEffect(() => {
    if (selectedWasher) {
      const updated = washers.find(w => w.id === selectedWasher.id);
      if (updated && updated.Washer_status !== selectedWasher.Washer_status) {
        setSelectedWasher(updated);
      }
    }
  }, [washers, selectedWasher]);

  const toggleStatus = async (washer: WasherData) => {
    const isReportedBroken = brokenWasherIds.has(washer.id);
    const currentParsed = isReportedBroken ? 'maintenance' : parseWasherStatus(washer.Washer_status);
    if (currentParsed === 'busy') {
      alert("ไม่สามารถเปลี่ยนสถานะได้ขณะเครื่องกำลังทำงาน");
      return;
    }
    if (currentParsed === 'offline') {
      alert("ไม่สามารถเปลี่ยนสถานะได้ขณะเครื่องขาดการเชื่อมต่อ (ออฟไลน์)");
      return;
    }

    const nextOn = currentParsed !== 'maintenance';

    if (nextOn && (washer.Queue_count ?? 0) > 0) {
      const proceed = window.confirm(`เครื่องนี้มีผู้ใช้รอคิวอยู่ ${washer.Queue_count} คิว คุณแน่ใจหรือไม่ว่าต้องการปิดปรับปรุง?`);
      if (!proceed) return;
    }

    const confirmMsg = nextOn 
      ? `คุณต้องการปิดปรับปรุง ${washer.Washer_name} ใช่หรือไม่?`
      : `คุณต้องการเปิดใช้งาน ${washer.Washer_name} ใช่หรือไม่?`;

    if (window.confirm(confirmMsg)) {
      try {
        await setMaintenance(washer.id, nextOn);
      } catch (error: any) {
        console.error("Error updating status:", error);
        alert(error?.message || "ไม่สามารถอัปเดตสถานะได้");
      }
    }
  };

  const dormitoryOptions = useMemo(
    () => Array.from(dormNames.entries()).sort(([, nameA], [, nameB]) => nameA.localeCompare(nameB, 'th')),
    [dormNames]
  );

  const washerFilterOptions = useMemo(
    () => washers.filter(washer => !selectedDormFilter || washer.Dormitory_ID === selectedDormFilter),
    [washers, selectedDormFilter]
  );

  const visibleWashers = useMemo(
    () => washerFilterOptions.filter(washer => !selectedWasherFilter || washer.id === selectedWasherFilter),
    [washerFilterOptions, selectedWasherFilter]
  );

  const visibleWasherStatus = useMemo(() => ({
    total: visibleWashers.length,
    available: visibleWashers.filter(
      washer => parseWasherStatus(washer.Washer_status) === 'ready' && !brokenWasherIds.has(washer.id)
    ).length,
  }), [brokenWasherIds, visibleWashers]);

  const washerDormMap = useMemo(() => {
    const map = new Map<string, string>();
    washers.forEach(w => map.set(w.id, w.Dormitory_ID));
    return map;
  }, [washers]);

  const scopedUsages = useMemo(() => {
    return usageHistory.filter(item => {
      if (selectedWasherFilter && item.Washer_ID !== selectedWasherFilter) return false;
      if (selectedDormFilter && washerDormMap.get(item.Washer_ID) !== selectedDormFilter) return false;
      return true;
    });
  }, [usageHistory, selectedWasherFilter, selectedDormFilter, washerDormMap]);

  const periodScopedUsages = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const startOf7Days = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0);

    return scopedUsages.filter(u => {
      const d = getUsageDate(u);
      if (!d) return false;

      if (analyticsPeriod === 'today') {
        return d >= startOfToday && d <= endOfToday;
      }
      if (analyticsPeriod === '7days') {
        return d >= startOf7Days && d <= endOfToday;
      }
      if (analyticsPeriod === 'month') {
        return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
      }
      if (analyticsPeriod === 'year') {
        return d.getFullYear() === now.getFullYear();
      }
      if (analyticsPeriod === 'custom') {
        if (!analyticsStartDate || !analyticsEndDate) return false;
        const start = new Date(analyticsStartDate + 'T00:00:00');
        const end = new Date(analyticsEndDate + 'T23:59:59');
        return d >= start && d <= end;
      }
      return true;
    });
  }, [scopedUsages, analyticsPeriod, analyticsStartDate, analyticsEndDate]);

  const analyticsTrendData = useMemo(() => {
    const now = new Date();

    if (analyticsPeriod === 'today') {
      const buckets: AnalyticsPoint[] = [
        { name: '00:00', revenue: 0, usage: 0, energy: 0, water: 0 },
        { name: '04:00', revenue: 0, usage: 0, energy: 0, water: 0 },
        { name: '08:00', revenue: 0, usage: 0, energy: 0, water: 0 },
        { name: '12:00', revenue: 0, usage: 0, energy: 0, water: 0 },
        { name: '16:00', revenue: 0, usage: 0, energy: 0, water: 0 },
        { name: '20:00', revenue: 0, usage: 0, energy: 0, water: 0 },
      ];

      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
      const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

      periodScopedUsages.forEach(u => {
        const d = getUsageDate(u);
        if (d && d >= startOfToday && d <= endOfToday) {
          const hour = d.getHours();
          const bucketIndex = Math.min(5, Math.floor(hour / 4));
          const price = Number(u.UsageHistory_price) || 0;
          const energy = getUsageEnergy(u);
          const water = getUsageWater(u);

          buckets[bucketIndex].revenue += price;
          buckets[bucketIndex].usage += 1;
          buckets[bucketIndex].energy = Number((buckets[bucketIndex].energy + energy).toFixed(2));
          buckets[bucketIndex].water += water;
        }
      });

      return buckets;
    }

    if (analyticsPeriod === '7days') {
      const dayNames = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
      const buckets: { date: Date; point: AnalyticsPoint }[] = [];

      for (let i = 6; i >= 0; i--) {
        const targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const dayName = dayNames[targetDate.getDay()];
        buckets.push({
          date: targetDate,
          point: { name: dayName, revenue: 0, usage: 0, energy: 0, water: 0 }
        });
      }

      periodScopedUsages.forEach(u => {
        const d = getUsageDate(u);
        if (!d) return;
        buckets.forEach(b => {
          if (
            d.getFullYear() === b.date.getFullYear() &&
            d.getMonth() === b.date.getMonth() &&
            d.getDate() === b.date.getDate()
          ) {
            const price = Number(u.UsageHistory_price) || 0;
            const energy = getUsageEnergy(u);
            const water = getUsageWater(u);

            b.point.revenue += price;
            b.point.usage += 1;
            b.point.energy = Number((b.point.energy + energy).toFixed(2));
            b.point.water += water;
          }
        });
      });

      return buckets.map(b => b.point);
    }

    if (analyticsPeriod === 'month') {
      const buckets: AnalyticsPoint[] = [
        { name: 'สัปดาห์ 1', revenue: 0, usage: 0, energy: 0, water: 0 },
        { name: 'สัปดาห์ 2', revenue: 0, usage: 0, energy: 0, water: 0 },
        { name: 'สัปดาห์ 3', revenue: 0, usage: 0, energy: 0, water: 0 },
        { name: 'สัปดาห์ 4', revenue: 0, usage: 0, energy: 0, water: 0 },
      ];

      periodScopedUsages.forEach(u => {
        const d = getUsageDate(u);
        if (d && d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) {
          const dateNum = d.getDate();
          let weekIndex = 0;
          if (dateNum <= 7) weekIndex = 0;
          else if (dateNum <= 14) weekIndex = 1;
          else if (dateNum <= 21) weekIndex = 2;
          else weekIndex = 3;

          const price = Number(u.UsageHistory_price) || 0;
          const energy = getUsageEnergy(u);
          const water = getUsageWater(u);

          buckets[weekIndex].revenue += price;
          buckets[weekIndex].usage += 1;
          buckets[weekIndex].energy = Number((buckets[weekIndex].energy + energy).toFixed(2));
          buckets[weekIndex].water += water;
        }
      });

      return buckets;
    }

    if (analyticsPeriod === 'year') {
      const monthNames = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
      const buckets: AnalyticsPoint[] = monthNames.map(m => ({
        name: m, revenue: 0, usage: 0, energy: 0, water: 0
      }));

      periodScopedUsages.forEach(u => {
        const d = getUsageDate(u);
        if (d && d.getFullYear() === now.getFullYear()) {
          const mIndex = d.getMonth();
          const price = Number(u.UsageHistory_price) || 0;
          const energy = getUsageEnergy(u);
          const water = getUsageWater(u);

          buckets[mIndex].revenue += price;
          buckets[mIndex].usage += 1;
          buckets[mIndex].energy = Number((buckets[mIndex].energy + energy).toFixed(2));
          buckets[mIndex].water += water;
        }
      });

      return buckets;
    }

    if (analyticsStartDate && analyticsEndDate) {
      const start = new Date(analyticsStartDate + 'T00:00:00');
      const end = new Date(analyticsEndDate + 'T23:59:59');
      const dayMap = new Map<string, AnalyticsPoint>();

      const curr = new Date(start);
      while (curr <= end) {
        const label = `${curr.getDate()}/${curr.getMonth() + 1}`;
        dayMap.set(label, { name: label, revenue: 0, usage: 0, energy: 0, water: 0 });
        curr.setDate(curr.getDate() + 1);
      }

      periodScopedUsages.forEach(u => {
        const d = getUsageDate(u);
        if (d && d >= start && d <= end) {
          const label = `${d.getDate()}/${d.getMonth() + 1}`;
          const point = dayMap.get(label);
          if (point) {
            const price = Number(u.UsageHistory_price) || 0;
            const energy = getUsageEnergy(u);
            const water = getUsageWater(u);

            point.revenue += price;
            point.usage += 1;
            point.energy = Number((point.energy + energy).toFixed(2));
            point.water += water;
          }
        }
      });

      return Array.from(dayMap.values());
    }

    return [
      { name: 'ไม่มีข้อมูล', revenue: 0, usage: 0, energy: 0, water: 0 }
    ];
  }, [periodScopedUsages, analyticsPeriod, analyticsStartDate, analyticsEndDate]);

  const analyticsTotals = useMemo(
    () => analyticsTrendData.reduce(
      (totals, point) => ({
        revenue: totals.revenue + point.revenue,
        usage: totals.usage + point.usage,
        energy: Number((totals.energy + point.energy).toFixed(1)),
        water: totals.water + point.water,
      }),
      { revenue: 0, usage: 0, energy: 0, water: 0 }
    ),
    [analyticsTrendData]
  );

  const sensorUsageCount = useMemo(() => {
    return periodScopedUsages.filter(hasSensorData).length;
  }, [periodScopedUsages]);

  const scopedPendingReports = useMemo(() => {
    if (selectedWasherFilter) return brokenWasherIds.has(selectedWasherFilter) ? 1 : 0;
    if (selectedDormFilter) {
      return washers.filter(
        washer => washer.Dormitory_ID === selectedDormFilter && brokenWasherIds.has(washer.id)
      ).length;
    }
    return pendingReports;
  }, [brokenWasherIds, pendingReports, selectedDormFilter, selectedWasherFilter, washers]);

  const scopedTimeSlotData = useMemo(() => {
    const slots = Array.from({ length: 24 }, (_, i) => ({
      name: `${String(i).padStart(2, '0')}:00`,
      usage: 0,
      hour: i,
    }));

    periodScopedUsages.forEach(u => {
      const d = getUsageDate(u);
      if (!d) return;
      const hour = d.getHours();
      if (hour >= 0 && hour < 24) {
        slots[hour].usage += 1;
      }
    });

    return slots;
  }, [periodScopedUsages]);

  const washerRevenueData = useMemo(() => {
    const revenueByWasher = new Map<string, number>();
    periodScopedUsages.forEach(u => {
      const prev = revenueByWasher.get(u.Washer_ID) || 0;
      revenueByWasher.set(u.Washer_ID, prev + (Number(u.UsageHistory_price) || 0));
    });

    return visibleWashers.map(washer => ({
      name: washer.Washer_name || 'เครื่องซักผ้า',
      revenue: revenueByWasher.get(washer.id) || 0,
    }));
  }, [visibleWashers, periodScopedUsages]);

  const selectedDormName = selectedDormFilter ? dormNames.get(selectedDormFilter) : '';
  const selectedWasherName = selectedWasherFilter
    ? washers.find(washer => washer.id === selectedWasherFilter)?.Washer_name
    : '';
  const analyticsScopeLabel = selectedWasherName || selectedDormName || 'ทุกหอพัก';

  const clearAnalyticsFilters = () => {
    setSelectedDormFilter('');
    setSelectedWasherFilter('');
    setAnalyticsPeriod('7days');
    setAnalyticsStartDate('');
    setAnalyticsEndDate('');
  };

  return (
    <div className="dashboard-wrapper owner-dashboard">
      <section className="analytics-heading">
        <div>
          <h1>ภาพรวมการใช้บริการ</h1>
        </div>
      </section>

      <section className="analytics-filter-card" aria-label="ตัวกรองข้อมูล Dashboard">
        <div className="analytics-filter-main">
          <div className="analytics-filter-field">
            <label htmlFor="dashboard-dorm-filter">หอพัก</label>
            <div className="analytics-select-wrap">
              <i className="fa-solid fa-building"></i>
              <select
                id="dashboard-dorm-filter"
                value={selectedDormFilter}
                onChange={event => setSelectedDormFilter(event.target.value)}
              >
                <option value="">ทุกหอพัก</option>
                {dormitoryOptions.map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="analytics-filter-field">
            <label htmlFor="dashboard-washer-filter">เครื่องซักผ้า</label>
            <div className="analytics-select-wrap">
              <i className="fa-solid fa-soap"></i>
              <select
                id="dashboard-washer-filter"
                value={selectedWasherFilter}
                onChange={event => setSelectedWasherFilter(event.target.value)}
              >
                <option value="">ทุกเครื่อง</option>
                {washerFilterOptions.map(washer => (
                  <option key={washer.id} value={washer.id}>{washer.Washer_name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="analytics-period-field">
            <span className="analytics-filter-label">ช่วงเวลา</span>
            <div className="analytics-period-tabs">
              {([
                ['today', 'วันนี้'],
                ['7days', '7 วัน'],
                ['month', 'เดือนนี้'],
                ['year', 'ปีนี้'],
                ['custom', 'กำหนดเอง'],
              ] as [AnalyticsPeriod, string][]).map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  className={analyticsPeriod === value ? 'active' : ''}
                  onClick={() => setAnalyticsPeriod(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <button type="button" className="analytics-clear-btn" onClick={clearAnalyticsFilters}>
            <i className="fa-solid fa-rotate-left"></i>
            ล้างตัวกรอง
          </button>
        </div>

        {analyticsPeriod === 'custom' && (
          <div className="analytics-custom-range">
            <label>
              <span>ตั้งแต่วันที่</span>
              <input type="date" value={analyticsStartDate} onChange={event => setAnalyticsStartDate(event.target.value)} />
            </label>
            <span className="analytics-date-separator">ถึง</span>
            <label>
              <span>ถึงวันที่</span>
              <input type="date" value={analyticsEndDate} onChange={event => setAnalyticsEndDate(event.target.value)} />
            </label>
          </div>
        )}

        <div className="analytics-filter-summary">
          <i className="fa-solid fa-filter"></i>
          กำลังแสดงข้อมูล: <strong>{analyticsScopeLabel}</strong>
        </div>
      </section>

      {/* Stats Cards Row */}
      <div className="stats-grid analytics-stats-grid">
        <div className="stat-card analytics-stat-card">
          <div className="stat-header">
            <span className="stat-title">จำนวนครั้งที่ใช้งาน</span>
            <div className="stat-icon icon-usage"><i className="fa-solid fa-arrow-rotate-right"></i></div>
          </div>
          <p className="stat-value">{analyticsTotals.usage.toLocaleString()}</p>
          <div className="stat-footer"><span>ครั้งในช่วงเวลาที่เลือก</span></div>
        </div>

        <div className="stat-card analytics-stat-card">
          <div className="stat-header">
            <span className="stat-title">รายได้รวม</span>
            <div className="stat-icon icon-revenue"><i className="fa-solid fa-baht-sign"></i></div>
          </div>
          <p className="stat-value">฿{analyticsTotals.revenue.toLocaleString()}</p>
          <div className="stat-footer"><span>รายได้ตามขอบเขตที่เลือก</span></div>
        </div>

        <div className="stat-card analytics-stat-card">
          <div className="stat-header">
            <span className="stat-title">การใช้ไฟฟ้า</span>
            <div className="stat-icon icon-energy"><i className="fa-solid fa-bolt"></i></div>
          </div>
          <p className="stat-value">{analyticsTotals.energy.toLocaleString()} <small>kWh</small></p>
          <div className="stat-footer">
            <span>มีข้อมูลเซนเซอร์ {sensorUsageCount} จาก {analyticsTotals.usage} รอบ</span>
          </div>
        </div>

        <div className="stat-card analytics-stat-card">
          <div className="stat-header">
            <span className="stat-title">การใช้น้ำ</span>
            <div className="stat-icon icon-water"><i className="fa-solid fa-droplet"></i></div>
          </div>
          <p className="stat-value">{analyticsTotals.water.toLocaleString()} <small>ลิตร</small></p>
          <div className="stat-footer">
            <span>มีข้อมูลเซนเซอร์ {sensorUsageCount} จาก {analyticsTotals.usage} รอบ</span>
          </div>
        </div>

        <div className="stat-card analytics-stat-card">
          <div className="stat-header">
            <span className="stat-title">Report ที่รอแก้ไข</span>
            <div className="stat-icon icon-reports"><i className="fa-solid fa-circle-exclamation"></i></div>
          </div>
          <p className="stat-value">{scopedPendingReports}</p>
          <div className="stat-footer">
            <span className={scopedPendingReports > 0 ? 'analytics-danger-text' : ''}>
              {scopedPendingReports > 0 ? 'มีรายการที่ต้องดำเนินการ' : 'ไม่มีปัญหาที่ค้างอยู่'}
            </span>
          </div>
        </div>
      </div>

      <section className="analytics-primary-grid">
        <article className="analytics-chart-card">
          <div className="analytics-card-header">
            <div>
              <span className="analytics-card-kicker">REVENUE TREND</span>
              <h2>แนวโน้มรายได้</h2>
              <p>{analyticsScopeLabel}</p>
            </div>
            <span className="analytics-unit-chip revenue">บาท</span>
          </div>
          <div className="analytics-chart-area">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analyticsTrendData} margin={{ top: 12, right: 16, left: 2, bottom: 4 }}>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} dy={8} />
                <YAxis axisLine={false} tickLine={false} width={48} tick={{ fill: '#64748b', fontSize: 12 }} tickFormatter={value => value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value} />
                <Tooltip
                  contentStyle={{ borderRadius: '12px', border: '1px solid #dbeafe', boxShadow: '0 12px 28px rgba(15, 23, 42, 0.12)' }}
                  formatter={value => [`฿${Number(value || 0).toLocaleString()}`, 'รายได้']}
                />
                <Line type="monotone" dataKey="revenue" stroke="#2563eb" strokeWidth={3} dot={{ r: 4, fill: '#ffffff', strokeWidth: 2 }} activeDot={{ r: 6 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="analytics-chart-card">
          <div className="analytics-card-header">
            <div>
              <span className="analytics-card-kicker usage">USAGE TREND</span>
              <h2>แนวโน้มจำนวนครั้งที่ใช้งาน</h2>
              <p>{analyticsScopeLabel}</p>
            </div>
            <span className="analytics-unit-chip usage">ครั้ง</span>
          </div>
          <div className="analytics-chart-area">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analyticsTrendData} margin={{ top: 12, right: 16, left: 2, bottom: 4 }}>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} dy={8} />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={42} tick={{ fill: '#64748b', fontSize: 12 }} />
                <Tooltip
                  contentStyle={{ borderRadius: '12px', border: '1px solid #d1fae5', boxShadow: '0 12px 28px rgba(15, 23, 42, 0.12)' }}
                  formatter={value => [`${Number(value || 0).toLocaleString()} ครั้ง`, 'จำนวนการใช้งาน']}
                />
                <Line type="monotone" dataKey="usage" stroke="#10b981" strokeWidth={3} dot={{ r: 4, fill: '#ffffff', strokeWidth: 2 }} activeDot={{ r: 6 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </article>
      </section>

      <div className="content-grid">
        <article className="analytics-comparison-card analytics-comparison-inline">
          <div className="analytics-card-header">
            <div>
              <span className="analytics-card-kicker comparison">MACHINE COMPARISON</span>
              <h2>รายได้แยกตามเครื่องซักผ้า</h2>
              <p>เปรียบเทียบเครื่องที่สร้างรายได้ภายใต้ตัวกรองปัจจุบัน</p>
            </div>
            <span className="analytics-unit-chip revenue">บาท</span>
          </div>
          <div className="analytics-comparison-chart">
            <ResponsiveContainer width="100%" height={360} minWidth={0}>
              <BarChart data={washerRevenueData} margin={{ top: 12, right: 16, left: 2, bottom: 12 }}>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  interval={0}
                  tick={{ fill: '#334155', fontSize: 11, fontWeight: 600 }}
                  dy={8}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={48}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  tickFormatter={value => value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value}
                />
                <Tooltip
                  cursor={{ fill: '#eff6ff' }}
                  contentStyle={{ borderRadius: '12px', border: '1px solid #dbeafe', boxShadow: '0 12px 28px rgba(15, 23, 42, 0.12)' }}
                  formatter={value => [`฿${Number(value || 0).toLocaleString()}`, 'รายได้']}
                />
                <Bar dataKey="revenue" fill="#3b82f6" radius={[8, 8, 0, 0]} maxBarSize={52} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        {/* Washer Status Grid Section */}
        <div className="washers-card">
          <div className="washers-header">
            <div>
              <span className="analytics-card-kicker status">MACHINE STATUS</span>
              <h2>สถานะเครื่องซักผ้ารวม</h2>
            </div>
            <span className="washer-availability-chip">
              <i className="fa-solid fa-circle-check"></i>
              ว่าง {visibleWasherStatus.available}/{visibleWasherStatus.total}
            </span>
          </div>
          <div className="washers-grid">
            {visibleWashers.map((washer, index) => {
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
                  {isReportedBroken && (
                    <span className="washer-report-badge" title="มี report ที่รอแก้ไข">
                      <i className="fa-solid fa-triangle-exclamation"></i>
                      1
                    </span>
                  )}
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
            {visibleWashers.length === 0 && (
              <div style={{gridColumn: '1/-1', textAlign: 'center', padding: '40px', color: '#64748b'}}>
                ไม่พบเครื่องซักผ้าตามตัวกรอง
              </div>
            )}
          </div>
        </div>
      </div>

      <section className="analytics-secondary-grid">
        <article className="analytics-chart-card">
          <div className="analytics-card-header">
            <div>
              <span className="analytics-card-kicker energy">ENERGY USAGE</span>
              <h2>การใช้ไฟฟ้า</h2>
              <p>หน่วยไฟฟ้าตามช่วงเวลาที่เลือก</p>
            </div>
            <span className="analytics-unit-chip energy">kWh</span>
          </div>
          <div className="analytics-chart-area">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analyticsTrendData} margin={{ top: 12, right: 16, left: 2, bottom: 4 }}>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} dy={8} />
                <YAxis axisLine={false} tickLine={false} width={42} tick={{ fill: '#64748b', fontSize: 12 }} />
                <Tooltip
                  cursor={{ fill: '#fff7ed' }}
                  contentStyle={{ borderRadius: '12px', border: '1px solid #fed7aa', boxShadow: '0 12px 28px rgba(15, 23, 42, 0.12)' }}
                  formatter={value => [`${Number(value || 0).toLocaleString()} kWh`, 'การใช้ไฟฟ้า']}
                />
                <Bar dataKey="energy" fill="#f59e0b" radius={[8, 8, 0, 0]} maxBarSize={48} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="analytics-chart-card">
          <div className="analytics-card-header">
            <div>
              <span className="analytics-card-kicker water">WATER USAGE</span>
              <h2>การใช้น้ำ</h2>
              <p>ปริมาณน้ำตามช่วงเวลาที่เลือก</p>
            </div>
            <span className="analytics-unit-chip water">ลิตร</span>
          </div>
          <div className="analytics-chart-area">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analyticsTrendData} margin={{ top: 12, right: 16, left: 2, bottom: 4 }}>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} dy={8} />
                <YAxis 
                  axisLine={false} 
                  tickLine={false} 
                  width={46} 
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  tickFormatter={value => value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value} 
                />
                <Tooltip
                  cursor={{ fill: '#f0f9ff' }}
                  contentStyle={{ borderRadius: '12px', border: '1px solid #bae6fd', boxShadow: '0 12px 28px rgba(15, 23, 42, 0.12)' }}
                  formatter={value => [`${Number(value || 0).toLocaleString()} ลิตร`, 'การใช้น้ำ']}
                />
                <Bar dataKey="water" fill="#0284c7" radius={[8, 8, 0, 0]} maxBarSize={48} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="analytics-chart-card popular-time-card">
          <div className="analytics-card-header">
            <div>
              <span className="analytics-card-kicker usage">POPULAR TIME</span>
              <h2>ช่วงเวลาที่มีการใช้บริการ</h2>
              <p>จำนวนครั้งแบ่งตามช่วงเวลา 1 ชั่วโมง ตามตัวกรองที่เลือก</p>
            </div>
            <span className="analytics-unit-chip usage">ครั้ง</span>
          </div>
          <div className="analytics-chart-area">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scopedTimeSlotData} margin={{ top: 12, right: 16, left: 2, bottom: 4 }}>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e2e8f0" />
                <XAxis 
                  dataKey="name" 
                  axisLine={false} 
                  tickLine={false} 
                  interval="preserveStartEnd"
                  tick={{ fill: '#64748b', fontSize: 11, fontWeight: 500 }} 
                  dy={8} 
                />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={42} tick={{ fill: '#64748b', fontSize: 12 }} />
                <Tooltip
                  cursor={{ fill: '#ecfdf5' }}
                  contentStyle={{ borderRadius: '12px', border: '1px solid #d1fae5', boxShadow: '0 12px 28px rgba(15, 23, 42, 0.12)' }}
                  formatter={value => [`${Number(value || 0).toLocaleString()} ครั้ง`, 'จำนวนการใช้งาน']}
                  labelFormatter={label => {
                    const startHour = parseInt(String(label).split(':')[0], 10);
                    if (!isNaN(startHour)) {
                      const nextHour = (startHour + 1) % 24;
                      return `ช่วงเวลา ${String(startHour).padStart(2, '0')}:00 - ${String(nextHour).padStart(2, '0')}:00 น.`;
                    }
                    return String(label);
                  }}
                />
                <Bar dataKey="usage" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </section>

      {/* Washer Detail Modal */}
      {selectedWasher && (() => {
        const currentWasher = washers.find(w => w.id === selectedWasher.id) || selectedWasher;
        const isReportedBroken = brokenWasherIds.has(currentWasher.id);
        const modalStatusKey = isReportedBroken ? 'maintenance' : parseWasherStatus(currentWasher.Washer_status);
        const isMaintenance = modalStatusKey === 'maintenance';
        const isBusy = modalStatusKey === 'busy';

        const washerUsages = usageHistory.filter(u => u.Washer_ID === currentWasher.id);
        const washerUsageCount = washerUsages.length;
        const washerRevenue = washerUsages.reduce((sum, u) => sum + (Number(u.UsageHistory_price) || 0), 0);
        const washerEnergyKwh = Number(washerUsages.reduce((sum, u) => sum + getUsageEnergy(u), 0).toFixed(1));
        const washerPendingReports = allReports.filter(r => r.Washer_ID === currentWasher.id && parseReportStatus(r.Report_status) === 'pending').length;
        const washerTotalReports = allReports.filter(r => r.Washer_ID === currentWasher.id).length;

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
                <div className="washer-modal-analytics">
                  <div className="washer-modal-metric">
                    <span>จำนวนครั้งใช้งาน</span>
                    <strong>{washerUsageCount.toLocaleString()} <small>ครั้ง</small></strong>
                  </div>
                  <div className="washer-modal-metric">
                    <span>รายได้รวม</span>
                    <strong>฿{washerRevenue.toLocaleString()}</strong>
                  </div>
                  <div className="washer-modal-metric">
                    <span>การใช้ไฟฟ้า</span>
                    <strong>{washerEnergyKwh.toLocaleString()} <small>kWh</small></strong>
                  </div>
                  <div className={`washer-modal-metric ${washerPendingReports > 0 ? 'has-report' : ''}`}>
                    <span>Report ค้างอยู่ / ทั้งหมด</span>
                    <strong>{washerPendingReports} / {washerTotalReports}</strong>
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

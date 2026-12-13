'use client';

import React, { useState, useEffect, useMemo } from 'react';
import '@/components/styles/dashboard.css';
import '@/components/styles/washer_info.css';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, LabelList } from 'recharts';
import { useOwnerData } from '@/services/OwnerDataContext';
import LoadingSpinner from '@/components/LoadingSpinner';
import { DormitoryData, UsageHistoryData, WasherBrandData } from '@/types/database';
import { fetchWasherBrandsMap } from '@/lib/dormitoryUtils';

type AnalyticsPeriod = 'all' | 'today' | '7days' | 'month' | 'year' | 'custom';

interface UtilityChartPoint {
  name: string;
  energy: number;
  water: number;
}

// แปลงและดึงวันที่จาก UsageHistoryData
const getUsageDate = (item: UsageHistoryData): Date | null => {
  const ts = item.created_at || item.UsageHistory_timestamp;
  if (!ts) return null;
  if (typeof (ts as { toDate?: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate();
  }
  if (ts instanceof Date) return ts;
  const d = new Date(ts as unknown as string | number);
  return isNaN(d.getTime()) ? null : d;
};

// คำนวณพลังงานไฟฟ้า (kWh) จาก Wh จริง (ถ้าไม่มีค่าเซนเซอร์ให้คืนค่า 0)
const getUsageEnergyKwh = (item: UsageHistoryData): number => {
  if (typeof item.energy_Wh === 'number' && !isNaN(item.energy_Wh) && item.energy_Wh > 0) {
    return item.energy_Wh / 1000;
  }
  return 0;
};

// คำนวณปริมาณน้ำ (ลิตร) จาก total_water_L จริง (ถ้าไม่มีค่าเซนเซอร์ให้คืนค่า 0)
const getUsageWaterL = (item: UsageHistoryData): number => {
  if (typeof item.total_water_L === 'number' && !isNaN(item.total_water_L) && item.total_water_L > 0) {
    return item.total_water_L;
  }
  return 0;
};

const formatMetric = (value: number): string =>
  Number(value.toFixed(2)).toLocaleString('th-TH', { maximumFractionDigits: 2 });

export default function UtilityUsagePage() {
  const { dorms, washers, washerTypes, usageHistory, loading, usageLoading } = useOwnerData();
  const [selectedDorm, setSelectedDorm] = useState<DormitoryData | null>(null);
  const [selectedDormFilter, setSelectedDormFilter] = useState('');
  const [selectedWasherFilter, setSelectedWasherFilter] = useState('');
  const [dormSearch, setDormSearch] = useState('');
  const [washerSearch, setWasherSearch] = useState('');
  const [washerBrands, setWasherBrands] = useState<Map<string, WasherBrandData>>(new Map());
  const [analyticsPeriod, setAnalyticsPeriod] = useState<AnalyticsPeriod>('all');
  const [analyticsStartDate, setAnalyticsStartDate] = useState('');
  const [analyticsEndDate, setAnalyticsEndDate] = useState('');

  useEffect(() => {
    fetchWasherBrandsMap().then(setWasherBrands);
  }, []);

  const sortedDorms = useMemo(
    () =>
      [...dorms].sort((a, b) =>
        String(a.Dormitory_name || '').localeCompare(String(b.Dormitory_name || ''), 'th')
      ),
    [dorms]
  );

  // กรอง usageHistory ตามช่วงเวลาที่เลือก
  const periodScopedUsages = useMemo(() => {
    if (analyticsPeriod === 'all') return usageHistory;

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const startOf7Days = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0);

    return usageHistory.filter((u) => {
      const d = getUsageDate(u);
      if (!d) return false;

      if (analyticsPeriod === 'today') return d >= startOfToday && d <= endOfToday;
      if (analyticsPeriod === '7days') return d >= startOf7Days && d <= endOfToday;
      if (analyticsPeriod === 'month') {
        return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
      }
      if (analyticsPeriod === 'year') return d.getFullYear() === now.getFullYear();
      if (analyticsPeriod === 'custom') {
        if (!analyticsStartDate || !analyticsEndDate) return false;
        const start = new Date(analyticsStartDate + 'T00:00:00');
        const end = new Date(analyticsEndDate + 'T23:59:59');
        return d >= start && d <= end;
      }
      return true;
    });
  }, [usageHistory, analyticsPeriod, analyticsStartDate, analyticsEndDate]);

  // สรุปค่าไฟฟ้า (kWh) และค่าน้ำ (ลิตร) รวมของแต่ละเครื่องซักผ้าตามช่วงเวลาที่เลือก
  const utilityByWasher = useMemo(() => {
    const map = new Map<string, { energyKwh: number; waterL: number }>();
    periodScopedUsages.forEach((item) => {
      if (!item.Washer_ID) return;
      const current = map.get(item.Washer_ID) || { energyKwh: 0, waterL: 0 };
      current.energyKwh += getUsageEnergyKwh(item);
      current.waterL += getUsageWaterL(item);
      map.set(item.Washer_ID, current);
    });
    return map;
  }, [periodScopedUsages]);

  // สรุปค่าไฟฟ้า (kWh) และค่าน้ำ (ลิตร) รวมของแต่ละหอพักตามช่วงเวลาที่เลือก
  const utilityByDorm = useMemo(() => {
    const map = new Map<string, { energyKwh: number; waterL: number }>();
    washers.forEach((washer) => {
      const dormId = washer.Dormitory_ID;
      if (!dormId) return;
      const washerStat = utilityByWasher.get(washer.id);
      if (!washerStat) return;
      const current = map.get(dormId) || { energyKwh: 0, waterL: 0 };
      current.energyKwh += washerStat.energyKwh;
      current.waterL += washerStat.waterL;
      map.set(dormId, current);
    });
    return map;
  }, [washers, utilityByWasher]);

  // กรองรายชื่อหอพักตามตัวกรองหอพักและคำค้นหา
  const filteredDorms = useMemo(() => {
    return sortedDorms.filter((dorm) => {
      if (selectedDormFilter && dorm.id !== selectedDormFilter) return false;
      if (dormSearch) {
        const term = dormSearch.toLowerCase();
        const matchName = dorm.Dormitory_name && dorm.Dormitory_name.toLowerCase().includes(term);
        const matchAddr = dorm.Dormitory_address && dorm.Dormitory_address.toLowerCase().includes(term);
        if (!matchName && !matchAddr) return false;
      }
      return true;
    });
  }, [sortedDorms, selectedDormFilter, dormSearch]);

  // เครื่องซักผ้าของหอพักที่กำลังเลือก
  const currentDormWashers = useMemo(
    () => (selectedDorm ? washers.filter((w) => w.Dormitory_ID === selectedDorm.id) : []),
    [selectedDorm, washers]
  );

  // กรองเครื่องซักผ้าตามตัวกรองเครื่องและคำค้นหาในตาราง
  const filteredWashers = currentDormWashers.filter((washer) => {
    if (selectedWasherFilter && washer.id !== selectedWasherFilter) return false;
    if (washerSearch) {
      const term = washerSearch.toLowerCase();
      const name = (washer.Washer_name || '').toLowerCase();
      if (!name.includes(term)) return false;
    }
    return true;
  });

  // ข้อมูลกราฟ: หน้ารวมแสดงแกน X เป็นรายหอพัก / หน้าเจาะลึกหอพักแสดงแกน X เป็นรายเครื่องซักผ้า
  const chartData = useMemo<UtilityChartPoint[]>(() => {
    if (!selectedDorm) {
      const targetDorms = selectedDormFilter
        ? sortedDorms.filter((d) => d.id === selectedDormFilter)
        : sortedDorms;

      return targetDorms.map((dorm) => {
        const totals = utilityByDorm.get(dorm.id) || { energyKwh: 0, waterL: 0 };
        return {
          name: dorm.Dormitory_name || 'ไม่ระบุหอพัก',
          energy: Number(totals.energyKwh.toFixed(2)),
          water: Number(totals.waterL.toFixed(2)),
        };
      });
    }

    const targetWashers = selectedWasherFilter
      ? currentDormWashers.filter((w) => w.id === selectedWasherFilter)
      : currentDormWashers;

    return targetWashers.map((washer) => {
      const totals = utilityByWasher.get(washer.id) || { energyKwh: 0, waterL: 0 };
      return {
        name: washer.Washer_name || 'เครื่องซักผ้า',
        energy: Number(totals.energyKwh.toFixed(2)),
        water: Number(totals.waterL.toFixed(2)),
      };
    });
  }, [selectedDorm, selectedDormFilter, selectedWasherFilter, sortedDorms, utilityByDorm, currentDormWashers, utilityByWasher]);

  const selectedDormTotals = selectedDorm
    ? utilityByDorm.get(selectedDorm.id) || { energyKwh: 0, waterL: 0 }
    : { energyKwh: 0, waterL: 0 };

  const selectedDormFilterName = selectedDormFilter
    ? sortedDorms.find((d) => d.id === selectedDormFilter)?.Dormitory_name || ''
    : '';
  const selectedWasherFilterName = selectedWasherFilter
    ? currentDormWashers.find((w) => w.id === selectedWasherFilter)?.Washer_name || ''
    : '';
  const chartScopeLabel = selectedDorm
    ? selectedWasherFilterName
      ? `${selectedDorm.Dormitory_name} · ${selectedWasherFilterName}`
      : selectedDorm.Dormitory_name
    : selectedDormFilterName || 'ทุกหอพัก';

  const clearFilters = () => {
    setSelectedDormFilter('');
    setSelectedWasherFilter('');
    setAnalyticsPeriod('all');
    setAnalyticsStartDate('');
    setAnalyticsEndDate('');
  };

  const isLoading = loading || usageLoading;

  const renderUtilityCharts = () => (
    <div style={{ marginTop: 0, marginBottom: '24px' }}>
      {/* แถบตัวกรองหอพักและช่วงเวลา */}
      <div className="analytics-filter-card" style={{ marginBottom: '20px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '14px',
          }}
        >
          {!selectedDorm ? (
            <div className="analytics-filter-field" style={{ minWidth: '220px', flex: '0 1 260px' }}>
              <label htmlFor="utility-dorm-filter">หอพัก</label>
              <div className="analytics-select-wrap">
                <i className="fa-solid fa-building"></i>
                <select
                  id="utility-dorm-filter"
                  value={selectedDormFilter}
                  onChange={(e) => setSelectedDormFilter(e.target.value)}
                >
                  <option value="">ทุกหอพัก</option>
                  {sortedDorms.map((dorm) => (
                    <option key={dorm.id} value={dorm.id}>
                      {dorm.Dormitory_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className="analytics-filter-field" style={{ minWidth: '220px', flex: '0 1 260px' }}>
              <label htmlFor="utility-washer-filter">เครื่องซักผ้า</label>
              <div className="analytics-select-wrap">
                <i className="fa-solid fa-soap"></i>
                <select
                  id="utility-washer-filter"
                  value={selectedWasherFilter}
                  onChange={(e) => setSelectedWasherFilter(e.target.value)}
                >
                  <option value="">ทุกเครื่อง</option>
                  {currentDormWashers.map((washer) => (
                    <option key={washer.id} value={washer.id}>
                      {washer.Washer_name || 'เครื่องซักผ้า'}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="analytics-period-field" style={{ flex: '1 1 380px' }}>
            <span className="analytics-filter-label">ช่วงเวลา</span>
            <div className="analytics-period-tabs" style={{ gridTemplateColumns: 'repeat(6, minmax(58px, 1fr))' }}>
              {([
                ['all', 'ทั้งหมด'],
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

          <button type="button" className="analytics-clear-btn" onClick={clearFilters}>
            <i className="fa-solid fa-rotate-left"></i>
            ล้างตัวกรอง
          </button>
        </div>

        {analyticsPeriod === 'custom' && (
          <div className="analytics-custom-range">
            <label>
              <span>ตั้งแต่วันที่</span>
              <input
                type="date"
                value={analyticsStartDate}
                onChange={(e) => setAnalyticsStartDate(e.target.value)}
              />
            </label>
            <span className="analytics-date-separator">ถึง</span>
            <label>
              <span>ถึงวันที่</span>
              <input
                type="date"
                value={analyticsEndDate}
                onChange={(e) => setAnalyticsEndDate(e.target.value)}
              />
            </label>
          </div>
        )}

        <div className="analytics-filter-summary">
          <i className="fa-solid fa-filter"></i>
          กำลังแสดงข้อมูล: <strong>{chartScopeLabel}</strong>
        </div>
      </div>

      <section className="analytics-secondary-grid" style={{ marginBottom: 0 }}>
        <article className="analytics-chart-card">
          <div className="analytics-card-header">
            <div>
              <span className="analytics-card-kicker energy">ENERGY USAGE</span>
              <h2>การใช้ไฟฟ้า</h2>
              <p>
                {selectedDorm
                  ? `หน่วยไฟฟ้าแยกตามเครื่องซักผ้า (${selectedDorm.Dormitory_name})`
                  : `หน่วยไฟฟ้าแยกตามหอพัก (${chartScopeLabel})`}
              </p>
            </div>
            <span className="analytics-unit-chip energy">kWh</span>
          </div>
          <div className="analytics-chart-area">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 24, right: 16, left: 2, bottom: 8 }}>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  interval={0}
                  tick={{ fill: '#334155', fontSize: 12, fontWeight: 600 }}
                  dy={8}
                />
                <YAxis axisLine={false} tickLine={false} width={42} tick={{ fill: '#64748b', fontSize: 12 }} />
                <Tooltip
                  cursor={{ fill: '#fff7ed' }}
                  contentStyle={{ borderRadius: '12px', border: '1px solid #fed7aa', boxShadow: '0 12px 28px rgba(15, 23, 42, 0.12)' }}
                  formatter={(value) => [`${Number(value || 0).toLocaleString()} kWh`, 'การใช้ไฟฟ้า']}
                />
                <Bar dataKey="energy" fill="#f59e0b" radius={[8, 8, 0, 0]} maxBarSize={52} isAnimationActive={false}>
                  <LabelList
                    dataKey="energy"
                    position="top"
                    formatter={(value) => {
                      const num = Number(value || 0);
                      return num > 0 ? `${formatMetric(num)}` : '';
                    }}
                    style={{ fill: '#b45309', fontSize: 11, fontWeight: 700 }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="analytics-chart-card">
          <div className="analytics-card-header">
            <div>
              <span className="analytics-card-kicker water">WATER USAGE</span>
              <h2>การใช้น้ำ</h2>
              <p>
                {selectedDorm
                  ? `ปริมาณน้ำแยกตามเครื่องซักผ้า (${selectedDorm.Dormitory_name})`
                  : `ปริมาณน้ำแยกตามหอพัก (${chartScopeLabel})`}
              </p>
            </div>
            <span className="analytics-unit-chip water">ลิตร</span>
          </div>
          <div className="analytics-chart-area">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 24, right: 16, left: 2, bottom: 8 }}>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  interval={0}
                  tick={{ fill: '#334155', fontSize: 12, fontWeight: 600 }}
                  dy={8}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={46}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  tickFormatter={(value) => (value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value)}
                />
                <Tooltip
                  cursor={{ fill: '#f0f9ff' }}
                  contentStyle={{ borderRadius: '12px', border: '1px solid #bae6fd', boxShadow: '0 12px 28px rgba(15, 23, 42, 0.12)' }}
                  formatter={(value) => [`${Number(value || 0).toLocaleString()} ลิตร`, 'การใช้น้ำ']}
                />
                <Bar dataKey="water" fill="#0284c7" radius={[8, 8, 0, 0]} maxBarSize={52} isAnimationActive={false}>
                  <LabelList
                    dataKey="water"
                    position="top"
                    formatter={(value) => {
                      const num = Number(value || 0);
                      return num > 0 ? `${formatMetric(num)}` : '';
                    }}
                    style={{ fill: '#0369a1', fontSize: 11, fontWeight: 700 }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </section>
    </div>
  );

  return (
    <div className="washer-info-container">
      {/* ===================== VIEW 1: เลือกระดับหอพัก ===================== */}
      {!selectedDorm ? (
        <>
          <div className="washer-info-header">
            <div>
              <h1 className="washer-info-title">ข้อมูลค่าไฟฟ้าและค่าน้ำ</h1>
              <p className="washer-info-subtitle">
                เลือกหอพักที่ต้องการดูสรุปการใช้ไฟฟ้าและปริมาณน้ำของเครื่องซักผ้า
              </p>
            </div>

            {dorms.length > 0 && (
              <div className="dorm-search-bar">
                <i className="fa-solid fa-magnifying-glass"></i>
                <input
                  type="text"
                  placeholder="ค้นหาชื่อหอพัก หรือ ที่อยู่..."
                  className="dorm-search-input"
                  value={dormSearch}
                  onChange={(e) => setDormSearch(e.target.value)}
                />
                {dormSearch && (
                  <button
                    type="button"
                    onClick={() => setDormSearch('')}
                    style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                )}
              </div>
            )}
          </div>

          {isLoading ? (
            <div style={{ textAlign: 'center', padding: '100px', color: '#64748b' }}>
              <LoadingSpinner label="กำลังโหลดข้อมูลค่าไฟฟ้าและค่าน้ำ..." />
            </div>
          ) : dorms.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '100px', color: '#64748b' }}>
              <i className="fa-solid fa-building-circle-xmark text-4xl text-gray-300 mb-3 block"></i>
              ไม่พบข้อมูลหอพักที่คุณดูแลในระบบ
            </div>
          ) : (
            <>
              {renderUtilityCharts()}

              {filteredDorms.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '60px', color: '#64748b' }}>
                  ไม่พบหอพักที่ตรงกับเงื่อนไขการค้นหา
                </div>
              ) : (
                <div className="dorm-select-grid">
                  {filteredDorms.map((dorm) => {
                    const dormTotals = utilityByDorm.get(dorm.id) || { energyKwh: 0, waterL: 0 };

                    return (
                      <div
                        key={dorm.id}
                        className="dorm-select-card"
                        onClick={() => {
                          setSelectedDorm(dorm);
                          setSelectedWasherFilter('');
                          setWasherSearch('');
                        }}
                      >
                        <div className="dorm-card-top">
                          {dorm.Dormitory_image_url ? (
                            <img
                              src={dorm.Dormitory_image_url}
                              alt={dorm.Dormitory_name}
                              className="dorm-card-img"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src =
                                  'https://placehold.co/400x300/f1f5f9/94a3b8?text=No+Image';
                              }}
                            />
                          ) : (
                            <div className="dorm-card-img-placeholder">
                              <i className="fa-solid fa-building"></i>
                            </div>
                          )}

                          <div className="dorm-card-info">
                            <h3 className="dorm-card-name" style={{ paddingRight: 0 }}>
                              {dorm.Dormitory_name}
                            </h3>
                            <p className="dorm-card-address">
                              <i className="fa-solid fa-location-dot"></i>
                              <span>{dorm.Dormitory_address || 'ไม่มีข้อมูลที่อยู่'}</span>
                            </p>
                          </div>
                        </div>

                        <div className="dorm-utility-cards-grid">
                          <div className="dorm-utility-card">
                            <div className="dorm-utility-card-header">
                              <span className="dorm-utility-card-title">การใช้ไฟฟ้า</span>
                              <div className="dorm-utility-card-icon energy">
                                <i className="fa-solid fa-bolt"></i>
                              </div>
                            </div>
                            <p className="dorm-utility-card-value">
                              {formatMetric(dormTotals.energyKwh)} <small>kWh</small>
                            </p>
                          </div>

                          <div className="dorm-utility-card">
                            <div className="dorm-utility-card-header">
                              <span className="dorm-utility-card-title">การใช้น้ำ</span>
                              <div className="dorm-utility-card-icon water">
                                <i className="fa-solid fa-droplet"></i>
                              </div>
                            </div>
                            <p className="dorm-utility-card-value">
                              {formatMetric(dormTotals.waterL)} <small>ลิตร</small>
                            </p>
                          </div>
                        </div>

                        <button className="dorm-card-btn" type="button">
                          <span>ดูข้อมูลรายเครื่อง</span>
                          <i className="fa-solid fa-arrow-right"></i>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </>
      ) : (
        /* ===================== VIEW 2: ตารางค่าไฟฟ้าและค่าน้ำรายเครื่อง ===================== */
        <>
          <button
            type="button"
            className="back-to-dorms-btn"
            onClick={() => {
              setSelectedDorm(null);
              setSelectedWasherFilter('');
              setWasherSearch('');
            }}
          >
            <i className="fa-solid fa-arrow-left"></i> กลับไปเลือกหอพัก
          </button>

          <div className="selected-dorm-banner">
            <div className="selected-dorm-main">
              {selectedDorm.Dormitory_image_url ? (
                <img
                  src={selectedDorm.Dormitory_image_url}
                  alt={selectedDorm.Dormitory_name}
                  className="dorm-card-img"
                  style={{ width: '56px', height: '56px' }}
                  onError={(e) => {
                    (e.target as HTMLImageElement).src =
                      'https://placehold.co/400x300/f1f5f9/94a3b8?text=No+Image';
                  }}
                />
              ) : (
                <div className="selected-dorm-icon">
                  <i className="fa-solid fa-building"></i>
                </div>
              )}
              <div>
                <h2 className="selected-dorm-title">{selectedDorm.Dormitory_name}</h2>
                <p className="selected-dorm-addr">
                  <i className="fa-solid fa-location-dot text-blue-500"></i>
                  {selectedDorm.Dormitory_address || 'ไม่มีข้อมูลที่อยู่'}
                </p>
              </div>
            </div>

            <div className="selected-dorm-summary">
              <span className="dorm-stat-badge energy">
                <i className="fa-solid fa-bolt"></i> ค่าไฟฟ้ารวม {formatMetric(selectedDormTotals.energyKwh)} kWh
              </span>
              <span className="dorm-stat-badge water">
                <i className="fa-solid fa-droplet"></i> ค่าน้ำรวม {formatMetric(selectedDormTotals.waterL)} ลิตร
              </span>
            </div>
          </div>

          {renderUtilityCharts()}

          {/* แถบค้นหาตารางเครื่องซักผ้า */}
          <div className="washer-table-toolbar">
            <div className="washer-toolbar-left">
              <div className="washer-search-input-wrap">
                <i className="fa-solid fa-magnifying-glass"></i>
                <input
                  type="text"
                  placeholder="ค้นหาชื่อเครื่องซักผ้า..."
                  className="washer-search-input"
                  value={washerSearch}
                  onChange={(e) => setWasherSearch(e.target.value)}
                />
                {washerSearch && (
                  <button
                    type="button"
                    onClick={() => setWasherSearch('')}
                    style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                )}
              </div>
            </div>

            <span style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>
              แสดง {filteredWashers.length} จากทั้งหมด {currentDormWashers.length} เครื่อง
            </span>
          </div>

          {/* ตารางข้อมูลค่าไฟฟ้าและค่าน้ำของเครื่องซักผ้า */}
          <div className="washer-table-wrapper">
            <table className="washer-data-table">
              <colgroup>
                <col style={{ width: '6%' }} />
                <col style={{ width: '16%' }} />
                <col style={{ width: '11%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '11%' }} />
                <col style={{ width: '12%' }} />
                <col style={{ width: '17%' }} />
                <col style={{ width: '17%' }} />
              </colgroup>
              <thead className="washer-table-thead">
                <tr>
                  <th className="washer-table-th" style={{ textAlign: 'center' }}>ลำดับ</th>
                  <th className="washer-table-th">ชื่อเครื่องซักผ้า</th>
                  <th className="washer-table-th">ประเภท</th>
                  <th className="washer-table-th">ความจุ</th>
                  <th className="washer-table-th">ราคาเริ่มต้น</th>
                  <th className="washer-table-th">แบรนด์</th>
                  <th className="washer-table-th">ค่าไฟฟ้ารวม</th>
                  <th className="washer-table-th">ค่าน้ำรวม</th>
                </tr>
              </thead>
              <tbody className="washer-table-tbody">
                {currentDormWashers.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '60px', color: '#64748b' }}>
                      <i className="fa-solid fa-soap text-3xl text-gray-300 mb-2 block"></i>
                      ยังไม่มีข้อมูลเครื่องซักผ้าในหอพักนี้
                    </td>
                  </tr>
                ) : filteredWashers.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                      ไม่พบเครื่องซักผ้าที่ตรงกับเงื่อนไขการค้นหา
                    </td>
                  </tr>
                ) : (
                  filteredWashers.map((washer, index) => {
                    const typeId = washer.Washer_Type_ID || washer.Washer_type_ID;
                    const typeInfo = typeId ? washerTypes.get(typeId) : null;
                    const capacity = typeInfo?.Capacity_kg ? `${typeInfo.Capacity_kg} kg` : '10 kg';
                    const brandInfo = washer.Washer_Brand_ID ? washerBrands.get(washer.Washer_Brand_ID) : null;
                    const brandName = brandInfo?.Brand_name || '-';
                    const washerTotals = utilityByWasher.get(washer.id) || { energyKwh: 0, waterL: 0 };

                    return (
                      <tr key={washer.id} className="washer-table-tr">
                        <td className="washer-table-td" style={{ textAlign: 'center', color: '#64748b', fontWeight: '600' }}>
                          {index + 1}
                        </td>
                        <td className="washer-table-td" style={{ fontWeight: '700', color: '#1e293b' }}>
                          {washer.Washer_name || 'เครื่องซักผ้า'}
                        </td>
                        <td className="washer-table-td">
                          {washer.Washer_type || 'ฝาหน้า'}
                        </td>
                        <td className="washer-table-td">
                          {capacity}
                        </td>
                        <td className="washer-table-td" style={{ fontWeight: '600', color: '#0f172a' }}>
                          ฿ {washer.Washer_price ?? 30}
                        </td>
                        <td className="washer-table-td">
                          {brandName}
                        </td>
                        <td className="washer-table-td">
                          <span className="dorm-stat-badge energy">
                            <i className="fa-solid fa-bolt"></i> {formatMetric(washerTotals.energyKwh)} kWh
                          </span>
                        </td>
                        <td className="washer-table-td">
                          <span className="dorm-stat-badge water">
                            <i className="fa-solid fa-droplet"></i> {formatMetric(washerTotals.waterL)} ลิตร
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/services/AuthContext';
import {
  DormitoryData,
  ReportData,
  UsageHistoryData,
  WasherData,
  WasherTypeData,
  parseReportStatus,
} from '@/types/database';
import {
  chunkArray,
  fetchDormitoriesByIds,
  fetchOwnerDormitoryIds,
  fetchWasherTypesMap,
} from '@/lib/dormitoryUtils';

interface OwnerDataContextType {
  dorms: DormitoryData[];
  dormNames: Map<string, string>;
  dormMap: Map<string, DormitoryData>;
  washerTypes: Map<string, WasherTypeData>;
  washers: WasherData[];
  reports: ReportData[];
  brokenWasherIds: Set<string>;
  pendingReportCount: number;
  usageHistory: UsageHistoryData[];
  loading: boolean;
  usageLoading: boolean;
  updateDormLocally: (dormId: string, patch: Partial<DormitoryData>) => void;
}

const OwnerDataContext = createContext<OwnerDataContextType>({
  dorms: [],
  dormNames: new Map(),
  dormMap: new Map(),
  washerTypes: new Map(),
  washers: [],
  reports: [],
  brokenWasherIds: new Set(),
  pendingReportCount: 0,
  usageHistory: [],
  loading: true,
  usageLoading: true,
  updateDormLocally: () => {},
});

export const OwnerDataProvider = ({ children }: { children: React.ReactNode }) => {
  const { ownerData } = useAuth();
  const ownerId = ownerData?.id || null;

  const [dorms, setDorms] = useState<DormitoryData[]>([]);
  const [washerTypes, setWasherTypes] = useState<Map<string, WasherTypeData>>(new Map());
  const [washers, setWashers] = useState<WasherData[]>([]);
  const [reports, setReports] = useState<ReportData[]>([]);
  const [usageHistory, setUsageHistory] = useState<UsageHistoryData[]>([]);
  const [loading, setLoading] = useState(true);
  const [usageLoading, setUsageLoading] = useState(true);

  const loadedWasherChunksRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    if (!ownerId) {
      setDorms([]);
      setWasherTypes(new Map());
      setWashers([]);
      setReports([]);
      setUsageHistory([]);
      setLoading(false);
      setUsageLoading(false);
      return;
    }

    let cancelled = false;
    const unsubWashersList: (() => void)[] = [];
    const unsubReportsList: (() => void)[] = [];

    const init = async () => {
      setLoading(true);
      setUsageLoading(true);
      loadedWasherChunksRef.current = new Set();

      try {
        const [dormIds, typeMap] = await Promise.all([
          fetchOwnerDormitoryIds(ownerId),
          fetchWasherTypesMap(),
        ]);

        if (cancelled) return;
        setWasherTypes(typeMap);

        if (dormIds.length === 0) {
          setDorms([]);
          setWashers([]);
          setReports([]);
          setUsageHistory([]);
          setLoading(false);
          setUsageLoading(false);
          return;
        }

        const dormChunks = chunkArray(dormIds, 30);
        const washersByChunk = new Map<number, WasherData[]>();
        const reportsByChunk = new Map<number, ReportData[]>();

        // ฟังการเปลี่ยนแปลงของ WASHER และ REPORT แบบ real-time ทันทีพร้อมกับดึง DORMITORY
        dormChunks.forEach((chunk, chunkIndex) => {
          const washerQ = query(collection(db, 'WASHER'), where('Dormitory_ID', 'in', chunk));
          const unsubW = onSnapshot(
            washerQ,
            snapshot => {
              if (cancelled) return;
              const chunkList = snapshot.docs.map(d => {
                const data = d.data() as WasherData;
                const typeId = data.Washer_Type_ID || data.Washer_type_ID;
                const typeInfo = typeId ? typeMap.get(typeId) : null;
                const effectiveType = typeInfo?.Type_name || data.Washer_type || 'ฝาหน้า';
                const effectivePrice = typeInfo?.Default_price ?? data.Washer_price ?? 30;

                return {
                  ...data,
                  id: d.id,
                  Washer_type: effectiveType,
                  Washer_price: effectivePrice,
                } as WasherData;
              });

              washersByChunk.set(chunkIndex, chunkList);
              loadedWasherChunksRef.current.add(chunkIndex);

              const merged = Array.from(washersByChunk.values()).flat();
              merged.sort((a, b) =>
                String(a.Washer_name || '').localeCompare(String(b.Washer_name || ''), 'th', { numeric: true })
              );
              setWashers(merged);

              if (loadedWasherChunksRef.current.size >= dormChunks.length) {
                setLoading(false);
                if (merged.length === 0) {
                  setUsageHistory([]);
                  setUsageLoading(false);
                }
              }
            },
            err => {
              console.error(`Error listening WASHER chunk ${chunkIndex}:`, err);
              setLoading(false);
            }
          );
          unsubWashersList.push(unsubW);

          const reportQ = query(collection(db, 'REPORT'), where('Dormitory_ID', 'in', chunk));
          const unsubR = onSnapshot(
            reportQ,
            snapshot => {
              if (cancelled) return;
              const chunkReports = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as ReportData));
              reportsByChunk.set(chunkIndex, chunkReports);
              setReports(Array.from(reportsByChunk.values()).flat());
            },
            err => {
              console.error(`Error listening REPORT chunk ${chunkIndex}:`, err);
            }
          );
          unsubReportsList.push(unsubR);
        });

        const dormList = await fetchDormitoriesByIds(dormIds);
        if (cancelled) return;
        setDorms(dormList);
      } catch (error) {
        console.error('Error initializing owner data:', error);
        if (!cancelled) {
          setLoading(false);
          setUsageLoading(false);
        }
      }
    };

    init();

    return () => {
      cancelled = true;
      unsubWashersList.forEach(u => u());
      unsubReportsList.forEach(u => u());
    };
  }, [ownerId]);

  // ติดตาม USAGE_HISTORY เฉพาะเมื่อรายการ Washer IDs เปลี่ยน (ไม่ re-subscribe เมื่อแค่ status เปลี่ยน)
  const washerIdsKey = useMemo(
    () =>
      Array.from(new Set(washers.map(w => w.id)))
        .sort()
        .join(','),
    [washers]
  );

  useEffect(() => {
    if (!ownerId) return;
    if (!washerIdsKey) {
      setUsageHistory([]);
      return;
    }

    const washerIds = washerIdsKey.split(',');
    const washerChunks = chunkArray(washerIds, 30);
    const usageByChunk = new Map<number, UsageHistoryData[]>();
    const loadedUsageChunks = new Set<number>();
    const unsubUsageList: (() => void)[] = [];

    setUsageLoading(true);

    washerChunks.forEach((chunk, chunkIndex) => {
      const usageQ = query(collection(db, 'USAGE_HISTORY'), where('Washer_ID', 'in', chunk));
      const unsub = onSnapshot(
        usageQ,
        snapshot => {
          const chunkUsages = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as UsageHistoryData));
          usageByChunk.set(chunkIndex, chunkUsages);
          loadedUsageChunks.add(chunkIndex);

          setUsageHistory(Array.from(usageByChunk.values()).flat());
          if (loadedUsageChunks.size >= washerChunks.length) {
            setUsageLoading(false);
          }
        },
        error => {
          console.error(`Error in onSnapshot USAGE_HISTORY (Chunk ${chunkIndex}):`, error);
          setUsageLoading(false);
        }
      );
      unsubUsageList.push(unsub);
    });

    return () => {
      unsubUsageList.forEach(u => u());
    };
  }, [ownerId, washerIdsKey]);

  const dormNames = useMemo(() => {
    const map = new Map<string, string>();
    dorms.forEach(d => map.set(d.id, d.Dormitory_name));
    return map;
  }, [dorms]);

  const dormMap = useMemo(() => {
    const map = new Map<string, DormitoryData>();
    dorms.forEach(d => map.set(d.id, d));
    return map;
  }, [dorms]);

  const { brokenWasherIds, pendingReportCount } = useMemo(() => {
    const ids = new Set<string>();
    let pending = 0;
    reports.forEach(r => {
      if (parseReportStatus(r.Report_status) === 'pending') {
        pending += 1;
        if (r.Washer_ID) ids.add(r.Washer_ID);
      }
    });
    return { brokenWasherIds: ids, pendingReportCount: pending };
  }, [reports]);

  const updateDormLocally = useCallback((dormId: string, patch: Partial<DormitoryData>) => {
    setDorms(prev => prev.map(d => (d.id === dormId ? { ...d, ...patch } : d)));
  }, []);

  const value = useMemo(
    () => ({
      dorms,
      dormNames,
      dormMap,
      washerTypes,
      washers,
      reports,
      brokenWasherIds,
      pendingReportCount,
      usageHistory,
      loading,
      usageLoading,
      updateDormLocally,
    }),
    [
      dorms,
      dormNames,
      dormMap,
      washerTypes,
      washers,
      reports,
      brokenWasherIds,
      pendingReportCount,
      usageHistory,
      loading,
      usageLoading,
      updateDormLocally,
    ]
  );

  return <OwnerDataContext.Provider value={value}>{children}</OwnerDataContext.Provider>;
};

export const useOwnerData = () => useContext(OwnerDataContext);

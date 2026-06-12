'use client';

import React, { useState, useEffect } from 'react';
import '@/components/styles/history_usage.css';
import { collection, query, where, getDocs, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/services/AuthContext';
import { UsageHistoryData, UserData } from '@/types/database';

interface HistoryItem {
  id: string;
  washerName: string;
  userName: string;
  price: number;
  timestamp: Date;
  status: string;
}

export default function HistoryUsagePage() {
  const { ownerData } = useAuth();
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (!ownerData?.id) return;

    let unsubscribe: () => void;

    const fetchHistory = async () => {
      try {
        // 1. ดึง Dormitory ID ทั้งหมดของ Owner
        const dormsQ = query(collection(db, 'DORMITORY'), where('Owner_ID', '==', ownerData.id));
        const dormsSnapshot = await getDocs(dormsQ);
        const dormIds = dormsSnapshot.docs.map(d => d.id);

        if (dormIds.length === 0) {
          setHistory([]);
          setLoading(false);
          return;
        }

        // 2. ดึงข้อมูลเครื่องซักผ้าทั้งหมดของหอพักเหล่านี้เพื่อหา Washer_ID
        const washersQ = query(collection(db, 'WASHER'), where('Dormitory_ID', 'in', dormIds));
        const washersSnapshot = await getDocs(washersQ);
        const washerIds = washersSnapshot.docs.map(d => d.id);
        const washerNameMap = new Map<string, string>();
        washersSnapshot.docs.forEach(d => washerNameMap.set(d.id, d.data().Washer_name));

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

        const userCache = new Map<string, string>();
        const unsubscribeList: (() => void)[] = [];
        const historyChunksMap = new Map<number, HistoryItem[]>();

        washerChunks.forEach((chunk, chunkIndex) => {
          const usageQ = query(
            collection(db, 'USAGE_HISTORY'),
            where('Washer_ID', 'in', chunk) 
          );

          const unsub = onSnapshot(usageQ, async (snapshot) => {
            const docs = snapshot.docs;
            
            // หา User_ID ที่ยังไม่มีใน Cache
            const missingUserIds = Array.from(new Set(
              docs.map(d => d.data().User_ID).filter(id => id && !userCache.has(id))
            )) as string[];

            if (missingUserIds.length > 0) {
              await Promise.all(missingUserIds.map(async (uid) => {
                try {
                  const userSnap = await getDoc(doc(db, 'USER', uid));
                  if (userSnap.exists()) {
                    const userData = userSnap.data() as UserData;
                    userCache.set(uid, userData.User_name || "ไม่ระบุชื่อ");
                  } else {
                    userCache.set(uid, "User Not Found");
                  }
                } catch {
                  userCache.set(uid, "Error");
                }
              }));
            }

            const chunkData = docs.map((document) => {
              const data = document.data() as UsageHistoryData;
              return {
                id: document.id,
                washerName: washerNameMap.get(data.Washer_ID) || "ไม่ระบุเครื่อง",
                userName: data.User_ID ? (userCache.get(data.User_ID) || "Loading...") : "General User",
                price: data.UsageHistory_price || 0,
                timestamp: data.UsageHistory_timestamp?.toDate() || new Date(),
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

  const filteredHistory = history.filter(item => 
    item.washerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    item.userName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleExportCSV = () => {
    if (history.length === 0) {
      alert('ไม่มีข้อมูลสำหรับส่งออก');
      return;
    }

    // Header ของ CSV
    const headers = ['วันที่-เวลา', 'เครื่องที่ใช้งาน', 'ผู้ใช้งาน', 'ราคา (บาท)', 'สถานะ'];
    
    // ข้อมูลใน CSV
    const csvData = history.map(item => [
      `"${item.timestamp.toLocaleString('th-TH')}"`,
      `"${item.washerName}"`,
      `"${item.userName}"`,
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
      <div className="history-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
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
        <div className="filter-bar">
          <input 
            type="text" 
            placeholder="ค้นหาชื่อเครื่อง หรือ ผู้ใช้งาน..." 
            className="search-input"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="history-table-wrapper">
          <table className="history-table">
            <thead>
              <tr>
                <th>ลำดับ</th>
                <th>วันที่ - เวลา</th>
                <th>เครื่องที่ใช้งาน</th>
                <th>ผู้ใช้งาน</th>
                <th>ราคา (บาท)</th>
                <th>สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{textAlign: 'center', padding: '40px'}}>กำลังโหลดข้อมูล...</td>
                </tr>
              ) : filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{textAlign: 'center', padding: '40px'}}>ไม่พบข้อมูลประวัติการใช้งาน</td>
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
                    <td>{item.userName}</td>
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

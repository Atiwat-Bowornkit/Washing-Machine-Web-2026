'use client';

import React, { useState, useEffect } from 'react';
import '@/components/styles/history_usage.css';
import { collection, query, where, getDocs, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/services/AuthContext';

export default function HistoryUsagePage() {
  const { ownerData } = useAuth();
  const [history, setHistory] = useState<any[]>([]);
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
        const dormIds = dormsSnapshot.docs.map(doc => doc.id);

        if (dormIds.length === 0) {
          setHistory([]);
          setLoading(false);
          return;
        }

        // 2. ดึงข้อมูลเครื่องซักผ้าทั้งหมดของหอพักเหล่านี้เพื่อหา Washer_ID
        const washersQ = query(collection(db, 'WASHER'), where('Dormitory_ID', 'in', dormIds));
        const washersSnapshot = await getDocs(washersQ);
        const washerIds = washersSnapshot.docs.map(doc => doc.id);
        const washerNameMap = new Map();
        washersSnapshot.docs.forEach(d => washerNameMap.set(d.id, d.data().Washer_name));

        if (washerIds.length === 0) {
          setHistory([]);
          setLoading(false);
          return;
        }

        // 3. ติดตาม USAGE_HISTORY โดยใช้ Washer_ID
        // หมายเหตุ: Firestore 'in' query รองรับได้สูงสุด 30 รายการ
        const usageQ = query(
          collection(db, 'USAGE_HISTORY'),
          where('Washer_ID', 'in', washerIds.slice(0, 30)) 
        );

        // ใช้ Cache นอก onSnapshot เพื่อให้จำข้อมูลผู้ใช้ข้ามการอัปเดตได้
        const userCache = new Map<string, string>();

        unsubscribe = onSnapshot(usageQ, async (snapshot) => {
          const docs = snapshot.docs;
          
          // รวบรวม User_ID ทั้งหมดที่ยังไม่มีใน Cache
          const missingUserIds = Array.from(new Set(
            docs.map(d => d.data().User_ID).filter(id => id && !userCache.has(id))
          )) as string[];

          // ดึงข้อมูลผู้ใช้ที่ขาดหายไปแบบขนาน
          if (missingUserIds.length > 0) {
            await Promise.all(missingUserIds.map(async (uid) => {
              try {
                const userSnap = await getDoc(doc(db, 'USER', uid));
                userCache.set(uid, userSnap.exists() ? userSnap.data().User_name : "User Not Found");
              } catch (err) {
                console.error("Error fetching user:", uid, err);
                userCache.set(uid, "Error Loading User");
              }
            }));
          }

          const historyData = docs.map((document) => {
            const data = document.data();
            return {
              id: document.id,
              washerName: washerNameMap.get(data.Washer_ID) || "ไม่ระบุเครื่อง",
              userName: data.User_ID ? (userCache.get(data.User_ID) || "Loading...") : "General User",
              price: data.UsageHistory_price || 0,
              timestamp: data.UsageHistory_timestamp?.toDate() || new Date(),
              status: 'Completed'
            };
          });

          // Sort by latest first
          historyData.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

          setHistory(historyData);
          setLoading(false);
        }, (error) => {
          console.error("Error in onSnapshot USAGE_HISTORY:", error);
          setLoading(false);
        });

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

  return (
    <div className="history-container">
      <div className="history-header">
        <h1 className="history-title">ประวัติการใช้งาน</h1>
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

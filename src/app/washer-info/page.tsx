'use client';

import React, { useState, useEffect } from 'react';
import '@/components/styles/washer_info.css';
import { collection, query, where, getDocs, onSnapshot, doc, updateDoc, documentId } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/services/AuthContext';
import { WasherData, WasherTypeData, parseWasherStatus, formatWasherStatusLabel } from '@/types/database';
import { fetchOwnerDormitoryIds, fetchWasherTypesMap } from '@/lib/dormitoryUtils';

export default function WasherInfoPage() {
  const { ownerData } = useAuth();
  const [washers, setWashers] = useState<WasherData[]>([]);
  const [loading, setLoading] = useState(true);
  const [dormNames, setDormNames] = useState<Map<string, string>>(new Map());
  const [washerTypes, setWasherTypes] = useState<Map<string, WasherTypeData>>(new Map());

  // State for Editing
  const [editingWasher, setEditingWasher] = useState<WasherData | null>(null);
  const [editForm, setEditForm] = useState({
    Washer_name: '',
    Washer_type: '',
    Washer_price: ''
  });

  useEffect(() => {
    if (!ownerData?.id) return;

    let unsubscribe: () => void;

    const setupWashersListener = async () => {
      try {
        // 1. ดึง Dormitory IDs ทั้งจาก OWNER_SHIP และ DORMITORY
        const dormIds = await fetchOwnerDormitoryIds(ownerData.id);

        if (dormIds.length === 0) {
          setWashers([]);
          setLoading(false);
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

        // ดึง WASHER_TYPE
        const typeMap = await fetchWasherTypesMap();
        setWasherTypes(typeMap);

        // 2. Listen to WASHER by dorm chunks
        const dormChunks = [];
        for (let i = 0; i < dormIds.length; i += 30) {
          dormChunks.push(dormIds.slice(i, i + 30));
        }

        const unsubList: (() => void)[] = [];
        const washersMapByChunk = new Map<number, WasherData[]>();

        dormChunks.forEach((chunk, chunkIndex) => {
          const washerQ = query(collection(db, 'WASHER'), where('Dormitory_ID', 'in', chunk));
          
          const unsub = onSnapshot(washerQ, (snapshot) => {
            const chunkList = snapshot.docs.map(document => {
              const data = document.data() as WasherData;
              const typeInfo = data.Washer_type_ID ? typeMap.get(data.Washer_type_ID) : null;
              const effectiveType = typeInfo?.Type_name || data.Washer_type || 'ฝาหน้า';
              const effectivePrice = typeInfo?.Default_price ?? data.Washer_price ?? 30;

              return {
                ...data,
                id: document.id,
                Washer_type: effectiveType,
                Washer_price: effectivePrice,
              } as WasherData;
            });

            washersMapByChunk.set(chunkIndex, chunkList);

            const allWashers = Array.from(washersMapByChunk.values()).flat();
            allWashers.sort((a, b) => 
              String(a.Washer_name || "").localeCompare(String(b.Washer_name || ""))
            );
            
            setWashers(allWashers);
            setLoading(false);
          });

          unsubList.push(unsub);
        });

        unsubscribe = () => unsubList.forEach(u => u());

      } catch (error) {
        console.error("Error setting up washers listener:", error);
        setLoading(false);
      }
    };

    setupWashersListener();

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [ownerData?.id]);

  const toggleStatus = async (washer: WasherData) => {
    const currentParsed = parseWasherStatus(washer.Washer_status);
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

  const handleEditClick = (washer: WasherData) => {
    setEditingWasher(washer);
    setEditForm({
      Washer_name: washer.Washer_name || '',
      Washer_type: washer.Washer_type || 'ฝาหน้า',
      Washer_price: washer.Washer_price?.toString() || '30'
    });
  };

  const handleSaveEdit = async () => {
    if (!editingWasher) return;

    try {
      const washerRef = doc(db, 'WASHER', editingWasher.id);
      await updateDoc(washerRef, {
        Washer_name: editForm.Washer_name,
        Washer_type: editForm.Washer_type,
        Washer_price: Number(editForm.Washer_price)
      });
      
      setEditingWasher(null);
      alert('แก้ไขข้อมูลสำเร็จ');
    } catch (error) {
      console.error("Error updating washer:", error);
      alert('เกิดข้อผิดพลาดในการบันทึกข้อมูล');
    }
  };

  return (
    <div className="washer-info-container">
      <div className="washer-info-header">
        <h1 className="washer-info-title">ข้อมูลเครื่องซักผ้า</h1>
      </div>

      {loading ? (
        <div style={{textAlign: 'center', padding: '100px', color: '#64748b'}}>กำลังโหลดข้อมูลเครื่องซักผ้า...</div>
      ) : washers.length === 0 ? (
        <div style={{textAlign: 'center', padding: '100px', color: '#64748b'}}>ไม่พบข้อมูลเครื่องซักผ้าในระบบ</div>
      ) : (
        <div className="washer-info-grid">
          {washers.map((washer) => {
            const statusKey = parseWasherStatus(washer.Washer_status);
            const isBusy = statusKey === 'busy';
            const isOffline = statusKey === 'offline';
            const isMaintenance = statusKey === 'maintenance';
            const typeInfo = washer.Washer_type_ID ? washerTypes.get(washer.Washer_type_ID) : null;
            const capacity = typeInfo?.Capacity_kg ? `${typeInfo.Capacity_kg} kg` : '10 kg';

            return (
              <div key={washer.id} className="washer-detail-card">
                <div className="washer-card-header">
                  <div className="washer-name-group">
                    <h3>{washer.Washer_name || 'เครื่องซักผ้า'}</h3>
                  </div>
                  <span className={`status-pill ${statusKey}`}>
                    {formatWasherStatusLabel(washer.Washer_status)}
                  </span>
                </div>

                <div className="washer-specs">
                  <div className="spec-item">
                    <span className="spec-label">หอพัก</span>
                    <span className="spec-value">{dormNames.get(washer.Dormitory_ID) || 'ไม่ระบุ'}</span>
                  </div>
                  <div className="spec-item">
                    <span className="spec-label">ประเภท</span>
                    <span className="spec-value">{washer.Washer_type || 'ฝาหน้า'}</span>
                  </div>
                  <div className="spec-item">
                    <span className="spec-label">ราคาเริ่มต้น</span>
                    <span className="spec-value">฿ {washer.Washer_price ?? 30}</span>
                  </div>
                  <div className="spec-item">
                    <span className="spec-label">ความจุ</span>
                    <span className="spec-value">{capacity}</span>
                  </div>
                </div>

                <div className="washer-actions">
                  <button 
                    className="action-btn btn-secondary"
                    onClick={() => toggleStatus(washer)}
                    disabled={isBusy || isOffline}
                    style={{ 
                      opacity: (isBusy || isOffline) ? 0.5 : 1,
                      cursor: (isBusy || isOffline) ? 'not-allowed' : 'pointer'
                    }}
                    title={isBusy ? "ไม่สามารถปิดปรับปรุงได้ขณะเครื่องกำลังทำงาน" : 
                           isOffline ? "ไม่สามารถเปลี่ยนสถานะได้ขณะเครื่องออฟไลน์" : ""}
                  >
                    <i className={`fa-solid ${isMaintenance ? 'fa-play' : 'fa-wrench'}`}></i>
                    {isMaintenance ? 'เปิดใช้งาน' : 'ปิดปรับปรุง'}
                  </button>
                  <button 
                    className="action-btn btn-primary-outline"
                    onClick={() => handleEditClick(washer)}
                  >
                    <i className="fa-solid fa-pen-to-square"></i>
                    แก้ไข
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Modal */}
      {editingWasher && (
        <div className="modal-overlay" onClick={() => setEditingWasher(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>แก้ไขข้อมูลเครื่องซักผ้า</h2>
              <button className="close-btn" onClick={() => setEditingWasher(null)}>×</button>
            </div>

            <div className="modal-body">
              <div className="form-group">
                <label className="form-label">ชื่อเครื่องซักผ้า</label>
                <input 
                  type="text" 
                  className="form-input"
                  value={editForm.Washer_name}
                  onChange={(e) => setEditForm({...editForm, Washer_name: e.target.value})}
                  placeholder="เช่น เครื่องที่ 1"
                />
              </div>

              <div className="form-group">
                <label className="form-label">ประเภทเครื่อง</label>
                <select 
                  className="form-input"
                  value={editForm.Washer_type}
                  onChange={(e) => setEditForm({...editForm, Washer_type: e.target.value})}
                >
                  <option value="ฝาหน้า">ฝาหน้า</option>
                  <option value="ฝาบน">ฝาบน</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">ราคาซัก (บาท)</label>
                <input 
                  type="number" 
                  className="form-input"
                  value={editForm.Washer_price}
                  onChange={(e) => setEditForm({...editForm, Washer_price: e.target.value})}
                />
              </div>
            </div>

            <div className="modal-footer" style={{ display: 'flex', flexDirection: 'row', justifyContent: 'flex-end', gap: '12px' }}>
              <button className="delete-btn-text" onClick={() => setEditingWasher(null)}>ยกเลิก</button>
              <button 
                className="save-btn" 
                onClick={handleSaveEdit}
                style={{ backgroundColor: '#3b82f6', color: 'white', border: 'none', padding: '10px 24px', borderRadius: '10px', fontWeight: '700', cursor: 'pointer' }}
              >
                บันทึกการเปลี่ยนแปลง
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */

import React, { useState, useEffect, useRef } from 'react';
import '@/components/styles/washer_info.css';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useOwnerData } from '@/services/OwnerDataContext';
import LoadingSpinner from '@/components/LoadingSpinner';
import { WasherData, DormitoryData, WasherBrandData, parseWasherStatus, formatWasherStatusLabel, READY, BUSY, MAINTENANCE, OFFLINE, washerStatusOf } from '@/types/database';
import { extractCoordinates, fetchWasherBrandsMap, setMaintenance } from '@/lib/dormitoryUtils';

export default function WasherInfoPage() {
  const { dorms, washers, washerTypes, loading, updateDormLocally } = useOwnerData();
  const [selectedDorm, setSelectedDorm] = useState<DormitoryData | null>(null);
  const [dormSearch, setDormSearch] = useState('');

  // Table Filter State for Selected Dorm Washers
  const [washerSearch, setWasherSearch] = useState('');
  const [washerStatusFilter, setWasherStatusFilter] = useState('all');

  // State for Editing Washer
  const [editingWasher, setEditingWasher] = useState<WasherData | null>(null);
  const [washerBrands, setWasherBrands] = useState<Map<string, WasherBrandData>>(new Map());
  const [editForm, setEditForm] = useState({
    Washer_name: '',
    Washer_type_id: '',
    Washer_Brand_ID: '',
    Washer_price: ''
  });
  const [isSavingWasher, setIsSavingWasher] = useState(false);
  const [washerModalError, setWasherModalError] = useState('');

  useEffect(() => {
    fetchWasherBrandsMap().then(setWasherBrands);
  }, []);

  // State for Editing Dormitory
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const [editingDorm, setEditingDorm] = useState<DormitoryData | null>(null);
  const [dormForm, setDormForm] = useState({
    Dormitory_name: '',
    Dormitory_address: '',
    Dormitory_image_url: '',
    Dormitory_lat: null as number | null,
    Dormitory_lng: null as number | null
  });
  const [isSavingDorm, setIsSavingDorm] = useState(false);
  const [dormModalError, setDormModalError] = useState('');

  // Close active modal on Escape (unless currently saving)
  useEffect(() => {
    if (!editingWasher && !editingDorm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (editingWasher && !isSavingWasher) setEditingWasher(null);
      if (editingDorm && !isSavingDorm) setEditingDorm(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingWasher, editingDorm, isSavingWasher, isSavingDorm]);

  // Leaflet Map Effect for Editing Dormitory
  useEffect(() => {
    if (!editingDorm) return;

    let mapInstance: any = null;
    let markerInstance: any = null;

    const initMap = async () => {
      const loadLeaflet = () => {
        return new Promise<any>((resolve) => {
          if ((window as any).L) {
            resolve((window as any).L);
            return;
          }
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
          document.head.appendChild(link);

          const script = document.createElement('script');
          script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
          script.onload = () => resolve((window as any).L);
          document.head.appendChild(script);
        });
      };

      const L = await loadLeaflet();
      const mapContainer = document.getElementById('washer-dorm-edit-map');
      if (!mapContainer) return;

      const initialLat = dormForm.Dormitory_lat;
      const initialLng = dormForm.Dormitory_lng;
      const hasCoordinates = !!(initialLat && initialLng);

      const defaultLat = 13.7563;
      const defaultLng = 100.5018;

      const mapLat = initialLat || defaultLat;
      const mapLng = initialLng || defaultLng;
      const zoomLevel = hasCoordinates ? 16 : 10;

      mapInstance = L.map('washer-dorm-edit-map').setView([mapLat, mapLng], zoomLevel);
      mapRef.current = mapInstance;

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors'
      }).addTo(mapInstance);

      delete L.Icon.Default.prototype._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
        iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
        shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
      });

      const updateMarker = (latVal: number, lngVal: number) => {
        if (markerInstance) {
          markerInstance.setLatLng([latVal, lngVal]);
        } else {
          markerInstance = L.marker([latVal, lngVal], { draggable: true }).addTo(mapInstance);
          markerInstance.on('dragend', () => {
            const position = markerInstance.getLatLng();
            setDormForm(prev => ({
              ...prev,
              Dormitory_lat: parseFloat(position.lat.toFixed(6)),
              Dormitory_lng: parseFloat(position.lng.toFixed(6))
            }));
          });
        }
        markerRef.current = markerInstance;
      };

      if (hasCoordinates) {
        updateMarker(mapLat, mapLng);
      }

      mapInstance.on('click', (e: any) => {
        const { lat, lng } = e.latlng;
        const newLat = parseFloat(lat.toFixed(6));
        const newLng = parseFloat(lng.toFixed(6));

        setDormForm(prev => ({
          ...prev,
          Dormitory_lat: newLat,
          Dormitory_lng: newLng
        }));

        if (markerInstance) {
          markerInstance.setLatLng([newLat, newLng]);
        } else {
          markerInstance = L.marker([newLat, newLng], { draggable: true }).addTo(mapInstance);
          markerInstance.on('dragend', () => {
            const position = markerInstance.getLatLng();
            setDormForm(prev => ({
              ...prev,
              Dormitory_lat: parseFloat(position.lat.toFixed(6)),
              Dormitory_lng: parseFloat(position.lng.toFixed(6))
            }));
          });
        }
        markerRef.current = markerInstance;
      });
    };

    const timer = setTimeout(() => {
      initMap();
    }, 300);

    return () => {
      clearTimeout(timer);
      if (mapInstance) {
        mapInstance.remove();
      }
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingDorm]);

  const handleGetCurrentLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const lat = parseFloat(position.coords.latitude.toFixed(6));
          const lng = parseFloat(position.coords.longitude.toFixed(6));
          
          setDormForm(prev => ({
            ...prev,
            Dormitory_lat: lat,
            Dormitory_lng: lng
          }));

          const map = mapRef.current;
          const L = (window as any).L;
          if (map && L) {
            map.setView([lat, lng], 16);
            if (markerRef.current) {
              markerRef.current.setLatLng([lat, lng]);
            } else {
              const marker = L.marker([lat, lng], { draggable: true }).addTo(map);
              marker.on('dragend', () => {
                const pos = marker.getLatLng();
                setDormForm(prev => ({
                  ...prev,
                  Dormitory_lat: parseFloat(pos.lat.toFixed(6)),
                  Dormitory_lng: parseFloat(pos.lng.toFixed(6))
                }));
              });
              markerRef.current = marker;
            }
          }
        },
        (error) => {
          alert("ไม่สามารถเข้าถึงตำแหน่งของคุณได้: " + error.message);
        },
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
      );
    } else {
      alert("เบราว์เซอร์ของคุณไม่สนับสนุนการระบุตำแหน่ง");
    }
  };

  const handleEditDormClick = (dorm: DormitoryData) => {
    setDormModalError('');
    setEditingDorm(dorm);
    const coords = extractCoordinates(dorm.Dormitory_location, dorm.Dormitory_lat, dorm.Dormitory_lng);
    setDormForm({
      Dormitory_name: dorm.Dormitory_name || '',
      Dormitory_address: dorm.Dormitory_address || '',
      Dormitory_image_url: dorm.Dormitory_image_url || '',
      Dormitory_lat: coords.lat,
      Dormitory_lng: coords.lng
    });
  };

  const handleSaveDormEdit = async () => {
    if (!editingDorm) return;
    if (!dormForm.Dormitory_name.trim()) {
      setDormModalError('กรุณากรอกชื่อหอพัก');
      return;
    }

    setDormModalError('');
    setIsSavingDorm(true);
    try {
      const dormRef = doc(db, 'DORMITORY', editingDorm.id);
      const hasCoords = dormForm.Dormitory_lat !== null && 
                        dormForm.Dormitory_lng !== null && 
                        !isNaN(Number(dormForm.Dormitory_lat)) && 
                        !isNaN(Number(dormForm.Dormitory_lng));

      const updateData: Record<string, any> = {
        Dormitory_name: dormForm.Dormitory_name.trim(),
        Dormitory_address: dormForm.Dormitory_address.trim(),
        Dormitory_image_url: dormForm.Dormitory_image_url.trim() || null,
        updated_at: serverTimestamp()
      };

      // เขียน Dormitory_location: {lat, lng} เฉพาะเมื่อมีพิกัดใหม่ที่ถูกต้อง ห้ามเขียนทับด้วย null
      if (hasCoords) {
        updateData.Dormitory_location = {
          lat: Number(dormForm.Dormitory_lat),
          lng: Number(dormForm.Dormitory_lng)
        };
      }

      await updateDoc(dormRef, updateData);

      updateDormLocally(editingDorm.id, updateData);

      if (selectedDorm && selectedDorm.id === editingDorm.id) {
        setSelectedDorm(prev => prev ? { ...prev, ...updateData } : null);
      }

      setEditingDorm(null);
    } catch (error) {
      console.error("Error updating dormitory:", error);
      setDormModalError("เกิดข้อผิดพลาดในการบันทึกข้อมูลหอพัก กรุณาลองใหม่อีกครั้ง");
    } finally {
      setIsSavingDorm(false);
    }
  };

  const toggleStatus = async (washer: WasherData) => {
    const currentParsed = parseWasherStatus(washer.Washer_status);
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

  const handleEditClick = (washer: WasherData) => {
    setWasherModalError('');
    const existingTypeId = washer.Washer_Type_ID || washer.Washer_type_ID || '';
    const matchedByName = !existingTypeId
      ? Array.from(washerTypes.values()).find(t => t.Type_name === washer.Washer_type)?.id || ''
      : existingTypeId;

    setEditingWasher(washer);
    setEditForm({
      Washer_name: washer.Washer_name || '',
      Washer_type_id: matchedByName,
      Washer_Brand_ID: washer.Washer_Brand_ID || '',
      Washer_price: washer.Washer_price?.toString() || '30'
    });
  };

  const handleSaveEdit = async () => {
    if (!editingWasher) return;
    if (!editForm.Washer_name.trim()) {
      setWasherModalError('กรุณากรอกชื่อเครื่องซักผ้า');
      return;
    }
    const numericPrice = Number(editForm.Washer_price);
    if (Number.isNaN(numericPrice) || numericPrice <= 0) {
      setWasherModalError('กรุณากรอกราคาซักที่ถูกต้อง (มากกว่า 0 บาท)');
      return;
    }

    setWasherModalError('');
    setIsSavingWasher(true);
    try {
      const washerRef = doc(db, 'WASHER', editingWasher.id);
      const updatePayload: Record<string, any> = {
        Washer_name: editForm.Washer_name.trim(),
        Washer_price: numericPrice,
        updated_at: serverTimestamp()
      };

      if (editForm.Washer_type_id) {
        updatePayload.Washer_Type_ID = editForm.Washer_type_id;
      }
      if (editForm.Washer_Brand_ID) {
        updatePayload.Washer_Brand_ID = editForm.Washer_Brand_ID;
      }

      await updateDoc(washerRef, updatePayload);

      setEditingWasher(null);
    } catch (error) {
      console.error("Error updating washer:", error);
      setWasherModalError('เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง');
    } finally {
      setIsSavingWasher(false);
    }
  };

  // กรองรายชื่อหอพักตามคำค้นหา
  const filteredDorms = dorms.filter(dorm => {
    if (!dormSearch) return true;
    const term = dormSearch.toLowerCase();
    return (
      (dorm.Dormitory_name && dorm.Dormitory_name.toLowerCase().includes(term)) ||
      (dorm.Dormitory_address && dorm.Dormitory_address.toLowerCase().includes(term))
    );
  });

  // เครื่องซักผ้าของหอพักที่กำลังเลือก
  const currentDormWashers = selectedDorm 
    ? washers.filter(w => w.Dormitory_ID === selectedDorm.id)
    : [];

  // กรองเครื่องซักผ้าตามคำค้นหาและสถานะในตาราง
  const filteredWashers = currentDormWashers.filter(washer => {
    if (washerSearch) {
      const term = washerSearch.toLowerCase();
      const name = (washer.Washer_name || '').toLowerCase();
      if (!name.includes(term)) return false;
    }
    if (washerStatusFilter !== 'all') {
      if (parseWasherStatus(washer.Washer_status) !== parseWasherStatus(washerStatusFilter)) return false;
    }
    return true;
  });

  const readyWashers = currentDormWashers.filter(w => parseWasherStatus(w.Washer_status) === 'ready').length;
  const busyWashers = currentDormWashers.filter(w => parseWasherStatus(w.Washer_status) === 'busy').length;
  const maintWashers = currentDormWashers.filter(w => parseWasherStatus(w.Washer_status) === 'maintenance').length;

  return (
    <div className="washer-info-container">
      {/* ===================== VIEW 1: เลือกระดับหอพัก ===================== */}
      {!selectedDorm ? (
        <>
          <div className="washer-info-header">
            <div>
              <h1 className="washer-info-title">ข้อมูลเครื่องซักผ้า</h1>
              <p className="washer-info-subtitle">เลือกหอพักที่ต้องการดูและจัดการสถานะเครื่องซักผ้า</p>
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
                    onClick={() => setDormSearch('')}
                    style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                )}
              </div>
            )}
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: '100px', color: '#64748b' }}>
              <LoadingSpinner label="กำลังโหลดข้อมูลหอพัก..." />
            </div>
          ) : dorms.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '100px', color: '#64748b' }}>
              <i className="fa-solid fa-building-circle-xmark text-4xl text-gray-300 mb-3 block"></i>
              ไม่พบข้อมูลหอพักที่คุณดูแลในระบบ
            </div>
          ) : filteredDorms.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '60px', color: '#64748b' }}>
              ไม่พบหอพักที่ตรงกับคำค้นหา &ldquo;{dormSearch}&rdquo;
            </div>
          ) : (
            <div className="dorm-select-grid">
              {filteredDorms.map((dorm) => {
                const dormWashers = washers.filter(w => w.Dormitory_ID === dorm.id);
                const readyCount = dormWashers.filter(w => parseWasherStatus(w.Washer_status) === 'ready').length;
                const busyCount = dormWashers.filter(w => parseWasherStatus(w.Washer_status) === 'busy').length;
                const maintCount = dormWashers.filter(w => parseWasherStatus(w.Washer_status) === 'maintenance').length;

                return (
                  <div 
                    key={dorm.id} 
                    className="dorm-select-card"
                    onClick={() => {
                      setSelectedDorm(dorm);
                      setWasherSearch('');
                      setWasherStatusFilter('all');
                    }}
                  >
                    {/* ปุ่มแก้ไขข้อมูลหอพักที่มุมบนขวา */}
                    <button 
                      className="dorm-card-edit-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleEditDormClick(dorm);
                      }}
                      title="แก้ไขข้อมูลหอพัก"
                      type="button"
                    >
                      <i className="fa-solid fa-pen-to-square"></i>
                      <span>แก้ไข</span>
                    </button>

                    <div className="dorm-card-top">
                      {dorm.Dormitory_image_url ? (
                        <img 
                          src={dorm.Dormitory_image_url} 
                          alt={dorm.Dormitory_name} 
                          className="dorm-card-img"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = "https://placehold.co/400x300/f1f5f9/94a3b8?text=No+Image";
                          }}
                        />
                      ) : (
                        <div className="dorm-card-img-placeholder">
                          <i className="fa-solid fa-building"></i>
                        </div>
                      )}

                      <div className="dorm-card-info">
                        <h3 className="dorm-card-name">{dorm.Dormitory_name}</h3>
                        <p className="dorm-card-address">
                          <i className="fa-solid fa-location-dot"></i>
                          <span>{dorm.Dormitory_address || "ไม่มีข้อมูลที่อยู่"}</span>
                        </p>
                      </div>
                    </div>

                    <div className="dorm-card-stats">
                      <span className="dorm-stat-badge total">
                        <i className="fa-solid fa-soap"></i> {dormWashers.length} เครื่อง
                      </span>
                      <span className="dorm-stat-badge ready">
                        <i className="fa-solid fa-circle-check"></i> {readyCount} ว่าง
                      </span>
                      <span className="dorm-stat-badge busy">
                        <i className="fa-solid fa-arrows-rotate"></i> {busyCount} ทำงาน
                      </span>
                      {maintCount > 0 && (
                        <span className="dorm-stat-badge maint">
                          <i className="fa-solid fa-triangle-exclamation"></i> {maintCount} ปรับปรุง
                        </span>
                      )}
                    </div>

                    <button className="dorm-card-btn" type="button">
                      <span>ดูเครื่องซักผ้า</span>
                      <i className="fa-solid fa-arrow-right"></i>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* ===================== VIEW 2: ดูเครื่องซักผ้าในหอพักที่เลือก (ตาราง) ===================== */
        <>
          <button 
            className="back-to-dorms-btn"
            onClick={() => {
              setSelectedDorm(null);
              setWasherSearch('');
              setWasherStatusFilter('all');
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
                    (e.target as HTMLImageElement).src = "https://placehold.co/400x300/f1f5f9/94a3b8?text=No+Image";
                  }}
                />
              ) : (
                <div className="selected-dorm-icon">
                  <i className="fa-solid fa-building"></i>
                </div>
              )}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h2 className="selected-dorm-title">{selectedDorm.Dormitory_name}</h2>
                  <button 
                    onClick={() => handleEditDormClick(selectedDorm)}
                    className="dorm-card-edit-btn"
                    style={{ position: 'static', padding: '3px 8px', fontSize: '11px' }}
                    title="แก้ไขข้อมูลหอพักนี้"
                  >
                    <i className="fa-solid fa-pen-to-square"></i> แก้ไข
                  </button>
                </div>
                <p className="selected-dorm-addr">
                  <i className="fa-solid fa-location-dot text-blue-500"></i>
                  {selectedDorm.Dormitory_address || "ไม่มีข้อมูลที่อยู่"}
                </p>
              </div>
            </div>

            <div className="selected-dorm-summary">
              <span className="dorm-stat-badge total">
                ทั้งหมด {currentDormWashers.length} เครื่อง
              </span>
              <span className="dorm-stat-badge ready">
                ว่าง {readyWashers}
              </span>
              <span className="dorm-stat-badge busy">
                กำลังทำงาน {busyWashers}
              </span>
              {maintWashers > 0 && (
                <span className="dorm-stat-badge maint">
                  ปิดปรับปรุง {maintWashers}
                </span>
              )}
            </div>
          </div>

          {/* แถบตัวกรองและค้นหาตารางเครื่องซักผ้า */}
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
                    onClick={() => setWasherSearch('')}
                    style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                )}
              </div>

              <select 
                className="washer-status-select"
                value={washerStatusFilter}
                onChange={(e) => setWasherStatusFilter(e.target.value)}
              >
                <option value="all">สถานะทั้งหมด</option>
                <option value="0">พร้อมใช้งาน (ว่าง)</option>
                <option value="1">กำลังทำงาน</option>
                <option value="2">ปิดปรับปรุง</option>
              </select>
            </div>

            <span style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>
              แสดง {filteredWashers.length} จากทั้งหมด {currentDormWashers.length} เครื่อง
            </span>
          </div>

          {/* ตารางข้อมูลเครื่องซักผ้า */}
          <div className="washer-table-wrapper">
            <table className="washer-data-table">
              <colgroup>
                <col style={{ width: '6%' }} />
                <col style={{ width: '15%' }} />
                <col style={{ width: '11%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '11%' }} />
                <col style={{ width: '11%' }} />
                <col style={{ width: '16%' }} />
                <col style={{ width: '20%' }} />
              </colgroup>
              <thead className="washer-table-thead">
                <tr>
                  <th className="washer-table-th" style={{ textAlign: 'center' }}>ลำดับ</th>
                  <th className="washer-table-th">ชื่อเครื่องซักผ้า</th>
                  <th className="washer-table-th">ประเภท</th>
                  <th className="washer-table-th">ความจุ</th>
                  <th className="washer-table-th">ราคาเริ่มต้น</th>
                  <th className="washer-table-th">แบรนด์</th>
                  <th className="washer-table-th">สถานะ</th>
                  <th className="washer-table-th" style={{ textAlign: 'center' }}>การดำเนินการ</th>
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
                    const statusKey = parseWasherStatus(washer.Washer_status);
                    const isBusy = statusKey === 'busy';
                    const isOffline = statusKey === 'offline';
                    const isMaintenance = statusKey === 'maintenance';
                    const typeId = washer.Washer_Type_ID || washer.Washer_type_ID;
                    const typeInfo = typeId ? washerTypes.get(typeId) : null;
                    const capacity = typeInfo?.Capacity_kg ? `${typeInfo.Capacity_kg} kg` : '10 kg';
                    const brandInfo = washer.Washer_Brand_ID ? washerBrands.get(washer.Washer_Brand_ID) : null;
                    const brandName = brandInfo?.Brand_name || '-';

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
                          <span className={`status-pill ${statusKey}`}>
                            {formatWasherStatusLabel(washer.Washer_status)}
                          </span>
                        </td>
                        <td className="washer-table-td" style={{ textAlign: 'center' }}>
                          <div className="washer-table-actions">
                            <button 
                              className={`table-action-btn ${isMaintenance ? 'table-btn-maint-open' : 'table-btn-maint-close'}`}
                              onClick={() => toggleStatus(washer)}
                              disabled={isBusy || isOffline}
                              title={isBusy ? "ไม่สามารถปิดปรับปรุงได้ขณะเครื่องกำลังทำงาน" : 
                                     isOffline ? "ไม่สามารถเปลี่ยนสถานะได้ขณะเครื่องออฟไลน์" : ""}
                            >
                              <i className={`fa-solid ${isMaintenance ? 'fa-play' : 'fa-wrench'}`}></i>
                              <span>{isMaintenance ? 'เปิดใช้งาน' : 'ปิดปรับปรุง'}</span>
                            </button>
                            <button 
                              className="table-action-btn table-btn-edit"
                              onClick={() => handleEditClick(washer)}
                              title="แก้ไขข้อมูลเครื่องซักผ้า"
                            >
                              <i className="fa-solid fa-pen-to-square"></i>
                              <span>แก้ไข</span>
                            </button>
                          </div>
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

      {/* Edit Washer Modal */}
      {editingWasher && (
        <div
          className="modal-overlay"
          onClick={() => !isSavingWasher && setEditingWasher(null)}
        >
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title-wrap">
                <div className="modal-icon-badge">
                  <i className="fa-solid fa-soap"></i>
                </div>
                <div>
                  <h2>แก้ไขข้อมูลเครื่องซักผ้า</h2>
                  <p className="modal-subtitle">
                    {editingWasher.Washer_name || editingWasher.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="close-btn"
                onClick={() => setEditingWasher(null)}
                disabled={isSavingWasher}
                aria-label="ปิดหน้าต่าง"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>

            <div className="modal-body">
              {washerModalError && (
                <div className="modal-error-banner">
                  <i className="fa-solid fa-circle-exclamation"></i>
                  <span>{washerModalError}</span>
                </div>
              )}

              <div className="form-group">
                <label className="form-label">
                  ชื่อเครื่องซักผ้า<span className="required-star">*</span>
                </label>
                <input
                  type="text"
                  className="form-input"
                  value={editForm.Washer_name}
                  onChange={(e) => {
                    setWasherModalError('');
                    setEditForm({ ...editForm, Washer_name: e.target.value });
                  }}
                  placeholder="เช่น เครื่องที่ 1"
                />
              </div>

              <div className="form-row-2">
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">ประเภทเครื่องซักผ้า</label>
                  <select
                    className="form-input"
                    value={editForm.Washer_type_id}
                    onChange={(e) => {
                      const selectedId = e.target.value;
                      const typeObj = washerTypes.get(selectedId);
                      setEditForm({
                        ...editForm,
                        Washer_type_id: selectedId,
                        Washer_price: typeObj ? typeObj.Default_price.toString() : editForm.Washer_price
                      });
                    }}
                  >
                    <option value="">เลือกประเภทเครื่องซักผ้า</option>
                    {Array.from(washerTypes.values()).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.Type_name} ({t.Capacity_kg} กก.)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    ราคาซัก (บาท)<span className="required-star">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    className="form-input"
                    value={editForm.Washer_price}
                    onChange={(e) => {
                      setWasherModalError('');
                      setEditForm({ ...editForm, Washer_price: e.target.value });
                    }}
                    placeholder="30"
                  />
                </div>
              </div>

              <div className="form-group" style={{ marginTop: '16px' }}>
                <label className="form-label">แบรนด์เครื่องซักผ้า</label>
                <select
                  className="form-input"
                  value={editForm.Washer_Brand_ID}
                  onChange={(e) => setEditForm({ ...editForm, Washer_Brand_ID: e.target.value })}
                >
                  <option value="">เลือกแบรนด์เครื่องซักผ้า (ถ้ามี)</option>
                  {Array.from(washerBrands.values()).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.Brand_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="modal-footer">
              <button
                className="cancel-btn"
                type="button"
                onClick={() => setEditingWasher(null)}
                disabled={isSavingWasher}
              >
                ยกเลิก
              </button>
              <button
                className="save-btn"
                type="button"
                onClick={handleSaveEdit}
                disabled={isSavingWasher || !editForm.Washer_name.trim()}
              >
                {isSavingWasher ? (
                  <>
                    <LoadingSpinner size="sm" light />
                    <span>กำลังบันทึก...</span>
                  </>
                ) : (
                  'บันทึกการเปลี่ยนแปลง'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Dormitory Modal */}
      {editingDorm && (
        <div
          className="modal-overlay"
          onClick={() => !isSavingDorm && setEditingDorm(null)}
        >
          <div
            className="modal-content modal-content-wide"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div className="modal-title-wrap">
                <div className="modal-icon-badge">
                  <i className="fa-solid fa-building"></i>
                </div>
                <div>
                  <h2>แก้ไขข้อมูลหอพัก</h2>
                  <p className="modal-subtitle">
                    {editingDorm.Dormitory_name || editingDorm.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="close-btn"
                onClick={() => setEditingDorm(null)}
                disabled={isSavingDorm}
                aria-label="ปิดหน้าต่าง"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>

            <div className="modal-body">
              {dormModalError && (
                <div className="modal-error-banner">
                  <i className="fa-solid fa-circle-exclamation"></i>
                  <span>{dormModalError}</span>
                </div>
              )}

              <div className="form-section">
                <h3 className="form-section-title">
                  <i className="fa-solid fa-circle-info text-blue-600"></i>
                  ข้อมูลทั่วไปของหอพัก
                </h3>
                <div className="form-group">
                  <label className="form-label">
                    ชื่อหอพัก<span className="required-star">*</span>
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    value={dormForm.Dormitory_name}
                    onChange={(e) => {
                      setDormModalError('');
                      setDormForm({ ...dormForm, Dormitory_name: e.target.value });
                    }}
                    placeholder="เช่น หอพักสตรีวิไล"
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">ที่อยู่หอพัก</label>
                  <textarea
                    className="form-input"
                    style={{ minHeight: '76px', resize: 'vertical' }}
                    value={dormForm.Dormitory_address}
                    onChange={(e) => setDormForm({ ...dormForm, Dormitory_address: e.target.value })}
                    placeholder="บ้านเลขที่ ซอย ถนน ตำบล อำเภอ จังหวัด..."
                  />
                </div>
              </div>

              <div className="form-section">
                <h3 className="form-section-title">
                  <i className="fa-solid fa-image text-blue-600"></i>
                  รูปภาพหน้าปกหอพัก
                </h3>
                <div className="form-group">
                  <label className="form-label">ลิงก์รูปภาพ (URL)</label>
                  <input
                    type="text"
                    className="form-input"
                    value={dormForm.Dormitory_image_url}
                    onChange={(e) => setDormForm({ ...dormForm, Dormitory_image_url: e.target.value })}
                    placeholder="เช่น /picture/dorm.jpg หรือ https://example.com/image.jpg"
                  />
                  <div className="modal-image-preview">
                    {dormForm.Dormitory_image_url ? (
                      <img
                        src={dormForm.Dormitory_image_url}
                        alt="Dorm Preview"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = "https://placehold.co/600x400/f1f5f9/94a3b8?text=Image+Not+Found";
                        }}
                      />
                    ) : (
                      <div className="modal-image-placeholder">
                        <i className="fa-regular fa-image" style={{ fontSize: '24px' }}></i>
                        <span>ยังไม่ได้ระบุรูปภาพ ตัวอย่างจะแสดงที่นี่</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="form-section">
                <h3 className="form-section-title">
                  <i className="fa-solid fa-location-dot text-blue-600"></i>
                  ตำแหน่งพิกัดและแผนที่
                </h3>
                <div className="form-row-2" style={{ marginBottom: '10px' }}>
                  <div>
                    <label className="form-label">ละติจูด (Latitude)</label>
                    <input
                      type="number"
                      step="any"
                      placeholder="เช่น 13.736717"
                      className="form-input"
                      value={dormForm.Dormitory_lat ?? ""}
                      onChange={(e) => setDormForm({ ...dormForm, Dormitory_lat: e.target.value ? Number(e.target.value) : null })}
                    />
                  </div>
                  <div>
                    <label className="form-label">ลองจิจูด (Longitude)</label>
                    <input
                      type="number"
                      step="any"
                      placeholder="เช่น 100.523186"
                      className="form-input"
                      value={dormForm.Dormitory_lng ?? ""}
                      onChange={(e) => setDormForm({ ...dormForm, Dormitory_lng: e.target.value ? Number(e.target.value) : null })}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleGetCurrentLocation}
                  className="locate-btn"
                >
                  <i className="fa-solid fa-location-crosshairs"></i>
                  ใช้ตำแหน่งปัจจุบันของฉัน
                </button>
                <p className="form-hint">คลิกบนแผนที่หรือลากหมุดเพื่อปรับตำแหน่งหอพักให้แม่นยำ</p>

                <div
                  id="washer-dorm-edit-map"
                  style={{
                    height: '220px',
                    width: '100%',
                    borderRadius: '10px',
                    border: '1px solid #cbd5e1',
                    marginTop: '8px',
                    zIndex: 1
                  }}
                ></div>
              </div>
            </div>

            <div className="modal-footer">
              <button
                className="cancel-btn"
                type="button"
                onClick={() => setEditingDorm(null)}
                disabled={isSavingDorm}
              >
                ยกเลิก
              </button>
              <button
                className="save-btn"
                type="button"
                onClick={handleSaveDormEdit}
                disabled={isSavingDorm || !dormForm.Dormitory_name.trim()}
              >
                {isSavingDorm ? (
                  <>
                    <LoadingSpinner size="sm" light />
                    <span>กำลังบันทึก...</span>
                  </>
                ) : (
                  'บันทึกข้อมูลหอพัก'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

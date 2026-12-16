'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */

import React, { useEffect, useRef, useState } from 'react';
import { parseGoogleMapsInput } from '@/lib/dormitoryUtils';

interface SearchResultItem {
  place_id: string | number;
  display_name: string;
  lat: string;
  lon: string;
}

interface DormitoryMapPickerProps {
  lat: number | null;
  lng: number | null;
  onChange: (lat: number | null, lng: number | null) => void;
  mapId?: string;
}

function loadLeaflet(): Promise<any> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && (window as any).L) {
      resolve((window as any).L);
      return;
    }

    if (!document.querySelector('link[data-leaflet-css]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      link.setAttribute('data-leaflet-css', 'true');
      document.head.appendChild(link);
    }

    const existingScript = document.querySelector('script[data-leaflet-js]') as HTMLScriptElement | null;
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve((window as any).L), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.setAttribute('data-leaflet-js', 'true');
    script.onload = () => resolve((window as any).L);
    document.head.appendChild(script);
  });
}

export default function DormitoryMapPicker({
  lat,
  lng,
  onChange,
  mapId = 'dormitory-google-map',
}: DormitoryMapPickerProps) {
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const onChangeRef = useRef(onChange);
  const initialCoordsRef = useRef({ lat, lng });

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const placeOrMoveMarker = (targetLat: number, targetLng: number, zoom?: number) => {
    const map = mapRef.current;
    const L = (window as any).L;
    if (!map || !L) return;

    if (typeof zoom === 'number') {
      map.setView([targetLat, targetLng], zoom, { animate: true });
    }

    if (markerRef.current) {
      markerRef.current.setLatLng([targetLat, targetLng]);
    } else {
      const marker = L.marker([targetLat, targetLng], { draggable: true }).addTo(map);
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        const nextLat = parseFloat(pos.lat.toFixed(6));
        const nextLng = parseFloat(pos.lng.toFixed(6));
        onChangeRef.current(nextLat, nextLng);
        setFeedback({ type: 'success', text: `ปักหมุดที่ (${nextLat}, ${nextLng})` });
      });
      markerRef.current = marker;
    }
  };

  // Initialize Leaflet + Google Maps tile layers once per mount
  useEffect(() => {
    let mapInstance: any = null;
    let isCancelled = false;

    const initMap = async () => {
      const L = await loadLeaflet();
      if (isCancelled) return;

      const mapContainer = document.getElementById(mapId);
      if (!mapContainer) return;

      const initLat = initialCoordsRef.current.lat;
      const initLng = initialCoordsRef.current.lng;
      const hasCoordinates = initLat !== null && initLng !== null && !Number.isNaN(initLat) && !Number.isNaN(initLng);

      const defaultLat = 13.7563;
      const defaultLng = 100.5018;

      const mapLat = hasCoordinates ? initLat : defaultLat;
      const mapLng = hasCoordinates ? initLng : defaultLng;
      const zoomLevel = hasCoordinates ? 17 : 6;

      mapInstance = L.map(mapId).setView([mapLat, mapLng], zoomLevel);
      mapRef.current = mapInstance;

      const googleRoadmap = L.tileLayer('https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
        attribution: '&copy; Google Maps',
      });
      const googleHybrid = L.tileLayer('https://{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
        attribution: '&copy; Google Maps',
      });

      googleRoadmap.addTo(mapInstance);
      L.control.layers({ 'แผนที่ (Google)': googleRoadmap, ดาวเทียม: googleHybrid }).addTo(mapInstance);

      delete L.Icon.Default.prototype._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
        iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
        shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
      });

      if (hasCoordinates) {
        placeOrMoveMarker(mapLat, mapLng);
      }

      mapInstance.on('click', (e: any) => {
        const newLat = parseFloat(e.latlng.lat.toFixed(6));
        const newLng = parseFloat(e.latlng.lng.toFixed(6));
        onChangeRef.current(newLat, newLng);
        placeOrMoveMarker(newLat, newLng);
        setFeedback({ type: 'success', text: `ปักหมุดที่ (${newLat}, ${newLng})` });
      });
    };

    const timer = setTimeout(() => {
      initMap();
    }, 200);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
      if (mapInstance) {
        mapInstance.remove();
      }
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [mapId]);

  // Trigger Leaflet resize when toggling expanded fullscreen mode
  useEffect(() => {
    const timer = setTimeout(() => {
      if (mapRef.current) {
        mapRef.current.invalidateSize();
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [isExpanded]);

  const handleSmartSearch = async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setFeedback({ type: 'error', text: 'กรุณาพิมพ์ชื่อสถานที่ วางลิงก์ Google Maps หรือกรอกพิกัด' });
      return;
    }

    setFeedback(null);
    setSearchResults([]);

    // 1. ตรวจสอบว่าเป็นลิงก์เต็ม Google Maps หรือพิกัดตรง ๆ หรือไม่
    const direct = parseGoogleMapsInput(trimmed);
    if (direct && direct !== 'short_link') {
      onChange(direct.lat, direct.lng);
      placeOrMoveMarker(direct.lat, direct.lng, 17);
      setFeedback({ type: 'success', text: `ดึงพิกัดสำเร็จ (${direct.lat}, ${direct.lng})` });
      return;
    }

    setIsSearching(true);
    try {
      // 2. ถ้าเป็นลิงก์ย่อ Google Maps (maps.app.goo.gl / goo.gl/maps) หรือ URL จาก Google ให้แกะผ่าน Server API
      const looksLikeGoogleUrl =
        direct === 'short_link' || /(?:https?:\/\/)?(?:www\.|maps\.)?(?:google\.com|google\.co\.th|goo\.gl)/i.test(trimmed);

      if (looksLikeGoogleUrl) {
        const res = await fetch('/api/resolve-map-link', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: trimmed }),
        });
        const data = await res.json();
        if (!res.ok) {
          setFeedback({ type: 'error', text: data.error || 'ไม่สามารถดึงพิกัดจากลิงก์นี้ได้' });
          return;
        }
        onChange(data.lat, data.lng);
        placeOrMoveMarker(data.lat, data.lng, 17);
        setFeedback({ type: 'success', text: `แกะลิงก์ Google Maps สำเร็จ (${data.lat}, ${data.lng})` });
        return;
      }

      // 3. ค้นหาชื่อสถานที่ / มหาวิทยาลัย / ถนน / หอพัก ผ่าน OpenStreetMap Nominatim (ฟรี รองรับภาษาไทย)
      const params = new URLSearchParams({
        format: 'json',
        q: trimmed,
        limit: '5',
        countrycodes: 'th',
        'accept-language': 'th,en',
      });
      const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`);
      if (!res.ok) {
        throw new Error('Search request failed');
      }
      const items: SearchResultItem[] = await res.json();

      if (!items || items.length === 0) {
        setFeedback({
          type: 'error',
          text: `ไม่พบสถานที่ "${trimmed}" ลองพิมพ์ชื่อถนน/ตำบล/มหาวิทยาลัย หรือกดปุ่มเปิด Google Maps เพื่อคัดลอกลิงก์มาวาง`,
        });
        return;
      }

      if (items.length === 1) {
        const only = items[0];
        const parsedLat = parseFloat(Number(only.lat).toFixed(6));
        const parsedLng = parseFloat(Number(only.lon).toFixed(6));
        onChange(parsedLat, parsedLng);
        placeOrMoveMarker(parsedLat, parsedLng, 17);
        setFeedback({ type: 'success', text: `พบสถานที่: ${only.display_name}` });
      } else {
        setSearchResults(items);
      }
    } catch (err) {
      console.error('Map search error:', err);
      setFeedback({ type: 'error', text: 'เกิดข้อผิดพลาดในการค้นหา กรุณาลองใหม่อีกครั้ง' });
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectSearchResult = (item: SearchResultItem) => {
    const parsedLat = parseFloat(Number(item.lat).toFixed(6));
    const parsedLng = parseFloat(Number(item.lon).toFixed(6));
    onChange(parsedLat, parsedLng);
    placeOrMoveMarker(parsedLat, parsedLng, 17);
    setSearchResults([]);
    setFeedback({ type: 'success', text: `เลือกตำแหน่ง: ${item.display_name}` });
  };

  const handleOpenGoogleMaps = () => {
    const hasCoords = lat !== null && lng !== null && !Number.isNaN(lat) && !Number.isNaN(lng);
    const url = hasCoords
      ? `https://www.google.com/maps/@${lat},${lng},17z`
      : 'https://www.google.com/maps';
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const hasValidCoords = lat !== null && lng !== null && !Number.isNaN(lat) && !Number.isNaN(lng);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      {/* Smart Single Search Box: ค้นหาชื่อสถานที่ + วางลิงก์ Google Maps (รวมลิงก์ย่อ) + พิกัด */}
      <div style={{ position: 'relative' }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <i
              className="fa-solid fa-magnifying-glass"
              style={{
                position: 'absolute',
                left: '12px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#94a3b8',
                fontSize: '13px',
                pointerEvents: 'none',
              }}
            />
            <input
              type="text"
              className="form-input"
              style={{ paddingLeft: '34px', minHeight: '40px', fontSize: '13px' }}
              placeholder="ค้นหาชื่อสถานที่/ม./ถนน หรือวางลิงก์ Google Maps (รวมลิงก์ย่อ) / พิกัด"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (feedback) setFeedback(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSmartSearch();
                }
              }}
            />
          </div>
          <button
            type="button"
            onClick={handleSmartSearch}
            disabled={isSearching}
            style={{
              backgroundColor: '#2563eb',
              color: '#ffffff',
              border: 'none',
              padding: '8px 14px',
              borderRadius: '10px',
              fontSize: '13px',
              fontWeight: 700,
              whiteSpace: 'nowrap',
              cursor: isSearching ? 'not-allowed' : 'pointer',
              opacity: isSearching ? 0.7 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <i className={`fa-solid ${isSearching ? 'fa-spinner fa-spin' : 'fa-magnifying-glass-location'}`} />
            {isSearching ? 'กำลังค้นหา...' : 'ค้นหา'}
          </button>
        </div>

        {/* Search Results Dropdown */}
        {searchResults.length > 0 && (
          <div
            style={{
              marginTop: '6px',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '10px',
              boxShadow: '0 10px 24px rgba(15, 23, 42, 0.12)',
              overflow: 'hidden',
              maxHeight: '190px',
              overflowY: 'auto',
            }}
          >
            {searchResults.map((item) => (
              <button
                key={item.place_id}
                type="button"
                onClick={() => handleSelectSearchResult(item)}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '9px 12px',
                  border: 'none',
                  borderBottom: '1px solid #f1f5f9',
                  backgroundColor: '#ffffff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '8px',
                  fontSize: '12.5px',
                  color: '#1e293b',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#eff6ff';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = '#ffffff';
                }}
              >
                <i className="fa-solid fa-location-dot" style={{ color: '#2563eb', marginTop: '3px', flexShrink: 0 }} />
                <span style={{ lineHeight: 1.4 }}>{item.display_name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          style={{
            fontSize: '12px',
            fontWeight: 600,
            padding: '7px 10px',
            borderRadius: '8px',
            backgroundColor: feedback.type === 'success' ? '#f0fdf4' : '#fef2f2',
            border: `1px solid ${feedback.type === 'success' ? '#bbf7d0' : '#fecaca'}`,
            color: feedback.type === 'success' ? '#15803d' : '#b91c1c',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <i className={`fa-solid ${feedback.type === 'success' ? 'fa-circle-check' : 'fa-circle-exclamation'}`} />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Map Container (Normal or Expanded Fullscreen Overlay) */}
      <div
        style={
          isExpanded
            ? {
                position: 'fixed',
                inset: 0,
                zIndex: 2000,
                backgroundColor: 'rgba(15, 23, 42, 0.72)',
                backdropFilter: 'blur(4px)',
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }
            : { position: 'relative' }
        }
      >
        {isExpanded && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              backgroundColor: '#ffffff',
              padding: '10px 16px',
              borderRadius: '12px',
              boxShadow: '0 4px 12px rgba(15, 23, 42, 0.15)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', fontWeight: 700, color: '#0f172a' }}>
              <i className="fa-solid fa-location-dot" style={{ color: '#2563eb' }} />
              <span>
                คลิกบนแผนที่หรือลากหมุดเพื่อเลือกตำแหน่ง
                {hasValidCoords ? ` (${lat}, ${lng})` : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsExpanded(false)}
              style={{
                backgroundColor: '#0f172a',
                color: '#ffffff',
                border: 'none',
                padding: '7px 14px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <i className="fa-solid fa-compress" />
              เสร็จสิ้น / ย่อกลับ
            </button>
          </div>
        )}

        <div style={{ position: 'relative', flex: isExpanded ? 1 : undefined }}>
          <div
            id={mapId}
            style={{
              height: isExpanded ? '100%' : '290px',
              minHeight: isExpanded ? '400px' : '290px',
              width: '100%',
              borderRadius: '12px',
              border: '1px solid #cbd5e1',
              zIndex: 1,
            }}
          />

          {!isExpanded && (
            <button
              type="button"
              onClick={() => setIsExpanded(true)}
              title="ขยายแผนที่เต็มจอเพื่อปักหมุดละเอียด"
              style={{
                position: 'absolute',
                bottom: '12px',
                right: '12px',
                zIndex: 400,
                backgroundColor: '#ffffff',
                color: '#0f172a',
                border: '1px solid #cbd5e1',
                padding: '6px 10px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 700,
                boxShadow: '0 2px 8px rgba(15, 23, 42, 0.14)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <i className="fa-solid fa-expand" style={{ color: '#2563eb' }} />
              ขยายเต็มจอ
            </button>
          )}
        </div>
      </div>

      {/* Lat / Lng Inputs + Open in Google Maps */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="form-label" style={{ fontSize: '12.5px' }}>ละติจูด (Latitude)</label>
          <input
            type="number"
            step="any"
            placeholder="เช่น 19.031615"
            className="form-input"
            style={{ minHeight: '38px', fontSize: '13px' }}
            value={lat ?? ''}
            onChange={(e) => {
              const nextLat = e.target.value !== '' ? Number(e.target.value) : null;
              onChange(nextLat, lng);
              if (nextLat !== null && lng !== null && !Number.isNaN(nextLat) && !Number.isNaN(lng)) {
                placeOrMoveMarker(nextLat, lng, 16);
              }
            }}
          />
        </div>
        <div>
          <label className="form-label" style={{ fontSize: '12.5px' }}>ลองจิจูด (Longitude)</label>
          <input
            type="number"
            step="any"
            placeholder="เช่น 99.926190"
            className="form-input"
            style={{ minHeight: '38px', fontSize: '13px' }}
            value={lng ?? ''}
            onChange={(e) => {
              const nextLng = e.target.value !== '' ? Number(e.target.value) : null;
              onChange(lat, nextLng);
              if (lat !== null && nextLng !== null && !Number.isNaN(lat) && !Number.isNaN(nextLng)) {
                placeOrMoveMarker(lat, nextLng, 16);
              }
            }}
          />
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
        <span style={{ fontSize: '11.5px', color: '#64748b' }}>
          คลิกบนแผนที่หรือลากหมุดเพื่อปรับตำแหน่ง (สลับโหมดดาวเทียมได้ที่มุมขวาบนของแผนที่)
        </span>
        <button
          type="button"
          onClick={handleOpenGoogleMaps}
          style={{
            backgroundColor: '#eff6ff',
            color: '#2563eb',
            border: '1px solid #bfdbfe',
            padding: '5px 10px',
            borderRadius: '8px',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
          }}
        >
          <i className="fa-solid fa-up-right-from-square" style={{ fontSize: '11px' }} />
          {hasValidCoords ? 'ตรวจสอบใน Google Maps' : 'เปิด Google Maps'}
        </button>
      </div>
    </div>
  );
}

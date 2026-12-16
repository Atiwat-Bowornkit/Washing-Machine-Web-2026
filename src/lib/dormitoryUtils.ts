import { collection, query, where, getDocs, GeoPoint, documentId, doc, runTransaction, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { DormitoryData, WasherTypeData, WasherBrandData, READY, BUSY, MAINTENANCE, washerStatusOf } from '@/types/database';

export function chunkArray<T>(items: T[], size = 30): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * ดึงรายการ Dormitory ID ทั้งหมดที่เป็นของ Owner
 * โดยค้นหาจาก OWNER_SHIP อย่างเดียวตามโครงสร้างใหม่
 */
export async function fetchOwnerDormitoryIds(ownerId: string): Promise<string[]> {
  if (!ownerId) return [];
  const dormIds = new Set<string>();

  try {
    const ownershipSnap = await getDocs(
      query(collection(db, 'OWNER_SHIP'), where('Owner_ID', '==', ownerId))
    );

    ownershipSnap.docs.forEach(docSnap => {
      const data = docSnap.data();
      if (data.Dormitory_ID) {
        dormIds.add(data.Dormitory_ID);
      }
    });
  } catch (error) {
    console.error('Error fetching owner dormitory IDs:', error);
  }

  return Array.from(dormIds);
}

/**
 * ดึงข้อมูล DORMITORY ตามรายการ ID แบบ parallel chunks
 */
export async function fetchDormitoriesByIds(dormIds: string[]): Promise<DormitoryData[]> {
  if (dormIds.length === 0) return [];

  const chunks = chunkArray(dormIds, 30);
  const snapshots = await Promise.all(
    chunks.map(chunk =>
      getDocs(query(collection(db, 'DORMITORY'), where(documentId(), 'in', chunk)))
    )
  );

  const dormList: DormitoryData[] = [];
  snapshots.forEach(snap => {
    snap.forEach(d => {
      const data = d.data() as DormitoryData;
      const coords = extractCoordinates(data.Dormitory_location, data.Dormitory_lat, data.Dormitory_lng);
      dormList.push({
        ...data,
        id: d.id,
        Dormitory_lat: coords.lat,
        Dormitory_lng: coords.lng,
      });
    });
  });

  return dormList;
}

/**
 * ดึงข้อมูล WASHER_TYPE ทั้งหมดเพื่อนำมาแมปประเภทและราคาเริ่มต้น (Default_price)
 */
export async function fetchWasherTypesMap(): Promise<Map<string, WasherTypeData>> {
  const typeMap = new Map<string, WasherTypeData>();
  try {
    const snap = await getDocs(collection(db, 'WASHER_TYPE'));
    snap.docs.forEach(d => {
      typeMap.set(d.id, { id: d.id, ...d.data() } as WasherTypeData);
    });
  } catch (error) {
    console.error('Error fetching washer types:', error);
  }
  return typeMap;
}

/**
 * ดึงข้อมูล WASHER_BRAND ทั้งหมดเพื่อนำมาแมปแบรนด์เครื่องซักผ้า
 */
export async function fetchWasherBrandsMap(): Promise<Map<string, WasherBrandData>> {
  const brandMap = new Map<string, WasherBrandData>();
  try {
    const snap = await getDocs(collection(db, 'WASHER_BRAND'));
    snap.docs.forEach(d => {
      brandMap.set(d.id, { id: d.id, ...d.data() } as WasherBrandData);
    });
  } catch (error) {
    console.error('Error fetching washer brands:', error);
  }
  return brandMap;
}

/**
 * แปลงตำแหน่งพิกัดจาก Map {lat, lng}, GeoPoint, Object, หรือ Array เป็น { lat, lng }
 * ตรวจสอบ Map {lat, lng} เป็นอันดับแรกตามโครงสร้างใหม่
 */
export function extractCoordinates(
  location?: GeoPoint | { lat?: number; lng?: number; latitude?: number; longitude?: number; _lat?: number; _long?: number } | [number, number] | any,
  fallbackLat?: number | null,
  fallbackLng?: number | null
): { lat: number | null; lng: number | null } {
  if (!location) {
    return {
      lat: fallbackLat ?? null,
      lng: fallbackLng ?? null,
    };
  }

  if (typeof location === 'object') {
    // 1. ตรวจสอบ Map ธรรมดา { lat, lng } เป็นอันดับแรกตามมาตรฐาน Firebase ใหม่
    if (typeof location.lat === 'number' && typeof location.lng === 'number') {
      return { lat: location.lat, lng: location.lng };
    }
    // รองรับกรณี lat/lng ถูกเก็บเป็นตัวเลขในรูป String
    if (location.lat !== undefined && location.lng !== undefined) {
      const latNum = Number(location.lat);
      const lngNum = Number(location.lng);
      if (!isNaN(latNum) && !isNaN(lngNum)) {
        return { lat: latNum, lng: lngNum };
      }
    }

    // 2. ถ้าเป็น GeoPoint หรือ Object ที่มี latitude / longitude
    if (typeof location.latitude === 'number' && typeof location.longitude === 'number') {
      return { lat: location.latitude, lng: location.longitude };
    }
    if (typeof location._lat === 'number' && typeof location._long === 'number') {
      return { lat: location._lat, lng: location._long };
    }

    // 3. ถ้าเป็น Array [lat, lng]
    if (Array.isArray(location) && location.length >= 2) {
      const lat = Number(location[0]);
      const lng = Number(location[1]);
      if (!isNaN(lat) && !isNaN(lng)) {
        return { lat, lng };
      }
    }
  }

  return {
    lat: fallbackLat ?? null,
    lng: fallbackLng ?? null,
  };
}

/**
 * คำนวณและอัปเดต DORMITORY.Washer_count (จำนวนเครื่องที่ไม่ได้ปิดปรับปรุง)
 */
export async function recountWashers(dormId: string): Promise<void> {
  if (!dormId) return;
  const snap = await getDocs(query(collection(db, 'WASHER'), where('Dormitory_ID', '==', dormId)));
  const activeCount = snap.docs.filter(d => washerStatusOf(d.data().Washer_status) !== MAINTENANCE).length;
  await updateDoc(doc(db, 'DORMITORY', dormId), {
    Washer_count: activeCount,
    updated_at: serverTimestamp()
  });
}

/**
 * เปลี่ยนสถานะเครื่องซักผ้าอย่างปลอดภัย (เปิดใช้งาน ↔ ปิดปรับปรุง)
 * ป้องกันการเปลี่ยนสถานะขณะเครื่องกำลังซัก (BUSY) ด้วย Firestore Transaction
 * และอัปเดต DORMITORY.Washer_count หลังเปลี่ยนสถานะสำเร็จ
 */
export async function setMaintenance(washerId: string, on: boolean): Promise<void> {
  const ref = doc(db, 'WASHER', washerId);
  let affectedDormId: string | null = null;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      throw new Error('ไม่พบข้อมูลเครื่องซักผ้า');
    }
    const data = snap.data();
    const s = washerStatusOf(data?.Washer_status);
    if (s === BUSY) {
      throw new Error('เครื่องกำลังทำงาน (ซักผ้าอยู่) ไม่สามารถเปลี่ยนสถานะได้');
    }
    if (on && s !== READY) return; // ปิดปรับปรุงได้เฉพาะตอนว่าง
    if (!on && s !== MAINTENANCE) return; // เปิดใช้งานได้เฉพาะตอนปิดปรับปรุง
    tx.update(ref, {
      Washer_status: on ? MAINTENANCE : READY,
      updated_at: serverTimestamp()
    });
    if (typeof data?.Dormitory_ID === 'string' && data.Dormitory_ID) {
      affectedDormId = data.Dormitory_ID;
    }
  });

  if (affectedDormId) {
    try {
      await recountWashers(affectedDormId);
    } catch (err) {
      console.error('Error recounting washers after setMaintenance:', err);
    }
  }
}

/**
 * แปลงลิงก์ Google Maps หรือพิกัดข้อความให้เป็น { lat, lng }
 */
export function parseGoogleMapsInput(input: string): { lat: number; lng: number } | 'short_link' | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(trimmed)) {
    return 'short_link';
  }

  // 1. พิกัดหมุดจริงใน URL Google Maps: !3d<lat>!4d<lng>
  const pinMatch = trimmed.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (pinMatch) {
    const lat = Number(pinMatch[1]);
    const lng = Number(pinMatch[2]);
    if (!Number.isNaN(lat) && !Number.isNaN(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { lat: parseFloat(lat.toFixed(6)), lng: parseFloat(lng.toFixed(6)) };
    }
  }

  // 2. พิกัดมุมมองใน URL Google Maps: @<lat>,<lng>
  const atMatch = trimmed.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (!Number.isNaN(lat) && !Number.isNaN(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { lat: parseFloat(lat.toFixed(6)), lng: parseFloat(lng.toFixed(6)) };
    }
  }

  // 3. Query params: ?q=<lat>,<lng> หรือ ll=<lat>,<lng>
  const queryMatch = trimmed.match(/(?:[?&](?:q|ll|query)=)(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i);
  if (queryMatch) {
    const lat = Number(queryMatch[1]);
    const lng = Number(queryMatch[2]);
    if (!Number.isNaN(lat) && !Number.isNaN(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { lat: parseFloat(lat.toFixed(6)), lng: parseFloat(lng.toFixed(6)) };
    }
  }

  // 4. พิกัดโดยตรง เช่น "19.031615, 99.92619"
  const plainMatch = trimmed.match(/^\(?\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*\)?$/);
  if (plainMatch) {
    const lat = Number(plainMatch[1]);
    const lng = Number(plainMatch[2]);
    if (!Number.isNaN(lat) && !Number.isNaN(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { lat: parseFloat(lat.toFixed(6)), lng: parseFloat(lng.toFixed(6)) };
    }
  }

  return null;
}

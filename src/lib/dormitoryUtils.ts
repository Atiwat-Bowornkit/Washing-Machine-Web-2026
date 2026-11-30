import { collection, query, where, getDocs, GeoPoint, documentId, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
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
 * เปลี่ยนสถานะเครื่องซักผ้าอย่างปลอดภัย (เปิดใช้งาน ↔ ปิดปรับปรุง)
 * ป้องกันการเปลี่ยนสถานะขณะเครื่องกำลังซัก (BUSY) ด้วย Firestore Transaction
 */
export async function setMaintenance(washerId: string, on: boolean): Promise<void> {
  const ref = doc(db, 'WASHER', washerId);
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
  });
}

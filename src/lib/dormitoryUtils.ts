import { collection, query, where, getDocs, GeoPoint } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { WasherTypeData } from '@/types/database';

/**
 * ดึงรายการ Dormitory ID ทั้งหมดที่เป็นของ Owner
 * โดยค้นหาจาก OWNER_SHIP ก่อน และเสริมด้วย DORMITORY (Owner_ID) เพื่อความเข้ากันได้
 */
export async function fetchOwnerDormitoryIds(ownerId: string): Promise<string[]> {
  if (!ownerId) return [];
  const dormIds = new Set<string>();

  try {
    // 1. ค้นหาจาก OWNER_SHIP
    const ownershipQ = query(collection(db, 'OWNER_SHIP'), where('Owner_ID', '==', ownerId));
    const ownershipSnap = await getDocs(ownershipQ);
    ownershipSnap.docs.forEach(docSnap => {
      const data = docSnap.data();
      if (data.Dormitory_ID) {
        dormIds.add(data.Dormitory_ID);
      }
    });

    // 2. ค้นหาจาก DORMITORY ที่มี Owner_ID ตรงกัน (เพื่อรองรับข้อมูลเดิม)
    const dormsQ = query(collection(db, 'DORMITORY'), where('Owner_ID', '==', ownerId));
    const dormsSnap = await getDocs(dormsQ);
    dormsSnap.docs.forEach(docSnap => dormIds.add(docSnap.id));
  } catch (error) {
    console.error('Error fetching owner dormitory IDs:', error);
  }

  return Array.from(dormIds);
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
 * แปลงตำแหน่งพิกัดจาก GeoPoint, Object, หรือ Array เป็น { lat, lng }
 */
export function extractCoordinates(
  location?: GeoPoint | { latitude: number; longitude: number; _lat?: number; _long?: number } | [number, number] | any,
  fallbackLat?: number | null,
  fallbackLng?: number | null
): { lat: number | null; lng: number | null } {
  if (!location) {
    return {
      lat: fallbackLat ?? null,
      lng: fallbackLng ?? null,
    };
  }

  // ถ้าเป็น GeoPoint หรือ Object ที่มี latitude / longitude
  if (typeof location === 'object') {
    if (typeof location.latitude === 'number' && typeof location.longitude === 'number') {
      return { lat: location.latitude, lng: location.longitude };
    }
    if (typeof location._lat === 'number' && typeof location._long === 'number') {
      return { lat: location._lat, lng: location._long };
    }
    // ถ้าเป็น Array [lat, lng]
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

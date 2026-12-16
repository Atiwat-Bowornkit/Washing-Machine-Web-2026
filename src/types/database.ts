import { Timestamp, GeoPoint } from 'firebase/firestore';

export interface OwnerData {
  id: string;
  Owner_ID?: string;
  Admin_ID?: string;
  Owner_name: string;
  Owner_email: string;
  Owner_tel?: string;
  Owner_phone?: string;
  Owner_address?: string;
  Owner_image_url?: string | null;
  photoURL?: string | null;
  FCM_token?: string;
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface AdminData {
  id: string;
  Admin_ID?: string;
  Admin_name: string;
  Admin_email: string;
  Admin_tel?: string;
  Admin_address?: string;
  Admin_image_url?: string | null;
  photoURL?: string | null;
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface DormitoryData {
  id: string;
  Dormitory_ID?: string;
  Dormitory_name: string;
  Dormitory_address?: string;
  Admin_ID?: string;
  Owner_ID?: string; // รองรับกรณี legacy หรือ fallback
  Dormitory_image_url?: string | null;
  Dormitory_location?: { lat: number; lng: number } | GeoPoint | { latitude: number; longitude: number } | [number, number] | null;
  Dormitory_lat?: number | null;
  Dormitory_lng?: number | null;
  Washer_count?: number;
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface OwnerShipData {
  id: string;
  Ownership_ID?: string;
  Owner_ID: string;
  Dormitory_ID: string;
  share_percentage?: number;
  role?: string;
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface WasherBrandData {
  id: string;
  Washer_Brand_ID?: string;
  Brand_name: string;
  Service_contact?: string;
  Warranty_months?: string | number;
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface WasherTypeData {
  id: string;
  Washer_Type_ID?: string;
  Type_name: string;
  Capacity_kg: number;
  Default_price: number;
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface WasherData {
  id: string;
  Washer_ID?: string;
  Washer_name: string;
  Washer_number?: string;
  Washer_type?: string; // legacy
  Washer_price?: number;
  Washer_duration?: number;
  // 0 = ว่าง, 1 = กำลังซัก, 2 = ปิดปรับปรุง, 3 = ขาดการเชื่อมต่อ (รองรับ legacy string ระหว่างถ่ายโอน)
  Washer_status: number | '0' | '1' | '2' | '3' | 'ready' | 'busy' | 'maintenance' | 'offline' | string;
  Washer_command?: number | string;
  Washer_location?: string;
  Washer_Type_ID?: string;
  Washer_type_ID?: string; // รองรับ legacy casing
  Washer_Brand_ID?: string;
  Dormitory_ID: string;
  Admin_ID?: string;
  Washer_finish_time?: Timestamp | null;
  Current_User_ID?: string | null;
  Current_Usage_ID?: string | null;
  Washer_last_seen?: Timestamp | null;
  Queue_count?: number;
  Clothes_detected?: boolean;
  Run_streak_seconds?: number;
  Last_cycle_end_at?: Timestamp | null;
  Queue_notified_ahead?: boolean;
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface QueueData {
  id: string;
  Queue_ID?: string;
  Queue_User_ID: string;
  Queue_position: number;
  Queue_status: number | string;
  Queue_created_at?: Timestamp;
  Queue_turn_started_at?: Timestamp;
  Queue_expires_at?: Timestamp;
}

export interface ReportData {
  id: string;
  Report_ID?: string;
  Report_name: string;
  Report_detail?: string;
  // 'pending' = รอแก้ไข, 'success' = แก้ไขแล้ว (รองรับ legacy '0' | '1')
  Report_status: 'pending' | 'success' | '0' | '1' | string;
  Report_timestamp?: Timestamp;
  created_at?: Timestamp;
  updated_at?: Timestamp;
  Report_image?: string | null;
  User_ID: string;
  User_name?: string;
  Washer_ID: string;
  Dormitory_ID: string;
}

export interface UsageHistoryData {
  id: string;
  UsageHistory_ID?: string;
  User_ID: string;
  Washer_ID: string;
  UsageHistory_price: number;
  UsageHistory_duration?: number;
  total_water_L?: number;
  avg_current_A?: number;
  peak_current_A?: number;
  energy_Wh?: number;
  weight_before_kg?: number;
  weight_after_kg?: number;
  UsageHistory_timestamp?: Timestamp;
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface TopupHistoryData {
  id: string;
  Topup_ID?: string;
  User_ID: string;
  Topup_amount: number;
  // 'pending' = รอดำเนินการ, 'success' = สำเร็จ (รองรับ legacy '0' | '1')
  Topup_status: 'pending' | 'success' | '0' | '1' | string;
  Topup_method?: string;
  Reference_ID?: string;
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface UserData {
  id: string;
  User_ID?: string;
  User_name: string;
  User_email: string;
  User_phone?: string;
  User_balance?: number;
  User_image_url?: string | null;
  FCM_token?: string;
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface NotificationData {
  id: string;
  Notification_ID?: string;
  User_ID?: string;
  Owner_ID?: string;
  title: string;
  subtitle?: string;
  detail?: string;
  is_unread: boolean;
  type?: string;
  Washer_ID?: string;
  Dormitory_ID?: string;
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

// ค่าคงที่สถานะเครื่องซักผ้าตามมาตรฐาน Firebase ใหม่
export const READY = 0;
export const BUSY = 1;
export const MAINTENANCE = 2;
export const OFFLINE = 3;

const LEGACY_STATUS_MAP: Record<string, number> = {
  ready: READY,
  busy: BUSY,
  maintenance: MAINTENANCE,
  offline: OFFLINE,
};

/**
 * แปลงสถานะเครื่องซักผ้าเป็นตัวเลขมาตรฐาน (0–3)
 * รองรับทั้งตัวเลขใหม่และค่าเก่า ('0', 'ready', 'busy', ...)
 */
export const washerStatusOf = (v: unknown): number => {
  if (typeof v === 'number') {
    if (v >= 0 && v <= 3) return v;
    return READY;
  }
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (s in LEGACY_STATUS_MAP) return LEGACY_STATUS_MAP[s];
    const n = Number(s);
    if (s !== '' && !Number.isNaN(n) && n >= 0 && n <= 3) return n;
  }
  return READY;
};

// Helper utilities for status conversion
export const parseWasherStatus = (status?: unknown): 'ready' | 'busy' | 'maintenance' | 'offline' => {
  const code = washerStatusOf(status);
  switch (code) {
    case READY: return 'ready';
    case BUSY: return 'busy';
    case MAINTENANCE: return 'maintenance';
    case OFFLINE: return 'offline';
    default: return 'ready';
  }
};

export const formatWasherStatusLabel = (status?: unknown): string => {
  const code = washerStatusOf(status);
  switch (code) {
    case READY: return 'พร้อมใช้งาน (ว่าง)';
    case BUSY: return 'กำลังทำงาน (ไม่ว่าง)';
    case MAINTENANCE: return 'ปิดปรับปรุง';
    case OFFLINE: return 'ขาดการเชื่อมต่อ (ออฟไลน์)';
    default: return 'พร้อมใช้งาน (ว่าง)';
  }
};

export const parseReportStatus = (status?: unknown): 'pending' | 'success' => {
  const s = String(status ?? '').trim().toLowerCase();
  if (s === '1' || s === 'success') return 'success';
  return 'pending'; // '0' or 'pending'
};

export const parseTopupStatus = (status?: unknown): 'pending' | 'success' => {
  const s = String(status ?? '').trim().toLowerCase();
  if (s === '1' || s === 'success') return 'success';
  return 'pending'; // '0' or 'pending'
};

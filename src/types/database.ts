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
  Dormitory_location?: GeoPoint | { lat: number; lng: number } | { latitude: number; longitude: number } | [number, number] | null;
  Dormitory_lat?: number | null;
  Dormitory_lng?: number | null;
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
  Washer_type?: string;
  Washer_price?: number;
  Washer_duration?: number;
  // "0" = ว่าง, "1" = ไม่ว่าง, "2" = ปิดปรับปรุง
  Washer_status: '0' | '1' | '2' | 'ready' | 'busy' | 'maintenance' | 'offline' | string;
  Washer_command?: string | number;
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
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface QueueData {
  id: string;
  Queue_ID?: string;
  Queue_User_ID: string;
  Queue_position: number;
  Queue_status: string;
  Queue_created_at?: Timestamp;
  Queue_turn_started_at?: Timestamp;
  Queue_expires_at?: Timestamp;
}

export interface ReportData {
  id: string;
  Report_ID?: string;
  Report_name: string;
  Report_detail?: string;
  // "0" = unsuccess (รอแก้ไข), "1" = success (แก้ไขแล้ว)
  Report_status: '0' | '1' | 'pending' | 'success' | string;
  Report_timestamp?: Timestamp;
  created_at?: Timestamp;
  updated_at?: Timestamp;
  Report_image?: string | null;
  User_ID: string;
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
  // "0" = pending, "1" = success
  Topup_status: '0' | '1' | string;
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

// Helper utilities for status conversion
export const parseWasherStatus = (status?: string | number): 'ready' | 'busy' | 'maintenance' | 'offline' => {
  const s = String(status ?? '0').trim();
  if (s === '0' || s === 'ready') return 'ready';
  if (s === '1' || s === 'busy') return 'busy';
  if (s === '2' || s === 'maintenance') return 'maintenance';
  if (s === 'offline') return 'offline';
  return 'ready';
};

export const formatWasherStatusLabel = (status?: string | number): string => {
  const parsed = parseWasherStatus(status);
  switch (parsed) {
    case 'ready': return 'พร้อมใช้งาน (ว่าง)';
    case 'busy': return 'กำลังทำงาน (ไม่ว่าง)';
    case 'maintenance': return 'ปิดปรับปรุง';
    case 'offline': return 'ออฟไลน์';
  }
};

export const parseReportStatus = (status?: string | number): 'pending' | 'success' => {
  const s = String(status ?? '0').trim();
  if (s === '1' || s === 'success') return 'success';
  return 'pending'; // '0' or 'pending'
};

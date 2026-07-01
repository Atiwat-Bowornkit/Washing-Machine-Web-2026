import { Timestamp } from 'firebase/firestore';

export interface OwnerData {
  id: string;
  Owner_ID: string;
  Owner_name: string;
  Owner_email: string;
  Owner_tel?: string;
  Owner_phone?: string;
  Owner_address?: string;
}

export interface AdminData {
  id: string;
  Admin_ID: string;
  Admin_name: string;
  Admin_email: string;
  Admin_tel?: string;
  Admin_address?: string;
}

export interface DormitoryData {
  id: string;
  Dormitory_name: string;
  Dormitory_address?: string;
  Owner_ID: string;
  Dormitory_image_url?: string | null;
  Dormitory_lat?: number | null;
  Dormitory_lng?: number | null;
}

export interface WasherData {
  id: string;
  Washer_name: string;
  Washer_type: string;
  Washer_price: number;
  Washer_status: 'ready' | 'busy' | 'maintenance' | 'offline';
  Dormitory_ID: string;
}

export interface ReportData {
  id: string;
  Report_name: string;
  Report_detail?: string;
  Report_status: 'pending' | 'success';
  Report_timestamp: Timestamp;
  Report_image?: string | null;
  User_ID: string;
  Washer_ID: string;
  Dormitory_ID: string;
}

export interface UsageHistoryData {
  id: string;
  User_ID: string;
  Washer_ID: string;
  UsageHistory_price: number;
  UsageHistory_timestamp: Timestamp;
}

export interface UserData {
  id: string;
  User_name: string;
  User_email: string;
  User_phone?: string;
}

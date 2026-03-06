/**
 * Типы для системы посещаемости
 */

export interface UserProfile {
  name: string;
  email: string;
  balance: number;
  role: 'Администратор' | 'Пользователь';
  scansCount: number;
  attendanceCount: number;
}

export interface ScanHistoryEntry {
  id: number;
  time: string;
  date: string;
  uid: string;
  userName: string;
  subject: string;
  url: string;
  attended: boolean;
  type?: 'scanned' | 'expired' | 'replaced';
}

export interface StatsData {
  month: string;
  scans: number;
  attendance: number;
}

export interface QRScanData {
  url: string;
  uid: string;
  userName: string;
  subject: string;
  timestamp: Date;
}


export type Language = 'en' | 'te';
export type UserRole = 'farmer' | 'provider' | 'staff' | 'admin';

export interface AuthUser {
  id: string;
  phone: string;
  roles: UserRole[];
  profileId?: string;
  farmerProfileId?: string;
  providerProfileId?: string;
  fullName?: string;
  preferredLanguage?: Language;
  districtId?: string;
  districtName?: string;
  state?: string;
}

export interface District {
  id: string;
  state: string;
  district_name: string;
  district_code: string;
}

export interface Crop {
  id: string;
  name: string;
  name_te: string;
  season: string;
  season_te: string;
  icon: string;
}

export interface EquipmentItem {
  id: string;
  equipment_type: 'tractor' | 'machine' | 'drone' | 'addon';
  name: string;
  name_te: string;
  category: string;
  category_te: string;
  description: string;
  description_te: string;
  hp?: string;
  implement?: string;
  with_operator: number;
  rate: number;
  unit_label: string;
  unit_label_te: string;
  rating: number;
  trips_completed: number;
  tag?: string;
  icon: string;
}

export interface StoreProduct {
  id: string;
  store_type: 'agri' | 'drip';
  name: string;
  name_te: string;
  category: string;
  category_te: string;
  price: number;
  unit: string;
  unit_te: string;
  rating: number;
  description: string;
  description_te: string;
  subsidy_eligible: number;
  icon: string;
}

export interface CartItem {
  id: string;
  name: string;
  name_te: string;
  price: number;
  unit: string;
  unit_te: string;
  quantity: number;
  category: string;
  icon: string;
  store_type?: string;
}

export interface BookingDraftItem {
  id: string;
  name: string;
  nameTe: string;
  unitRate: number;
  unitType: string;
  unitTypeTe: string;
  quantity: number;
  icon?: string;
}

export interface BookingDraft {
  bookingType: 'tractor' | 'drone' | 'machine' | 'package';
  cropId?: string;
  cropName: string;
  cropNameTe: string;
  acres: number;
  services: BookingDraftItem[];
  scheduledDate: string;
  timeWindow: string;
  address: string;
  notes: string;
  couponCode: string;
}

export interface WalletTransaction {
  id: string;
  title: string;
  titleTe: string;
  amount: number;
  type: 'credit' | 'debit';
  category: string;
  referenceId?: string;
  date: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  title_te: string;
  body: string;
  body_te: string;
  category: string;
  link_url?: string;
  is_read: number;
  created_at: string;
}

export function getTomorrowDateIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().split('T')[0];
}

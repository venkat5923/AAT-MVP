// Standard API Response Envelope
export interface ApiResponse<T = any> {
  success: boolean;
  data: T;
  correlationId: string;
}

export interface ApiErrorDetail {
  field?: string;
  issue: string;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details: ApiErrorDetail[];
  correlationId: string;
}

export interface ApiErrorResponse {
  error: ApiErrorBody;
}

export class DomainError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details: ApiErrorDetail[];

  constructor(statusCode: number, code: string, message: string, details: ApiErrorDetail[] = []) {
    super(message);
    this.name = 'DomainError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

// User & Role Types
export type UserRole = 'farmer' | 'provider' | 'staff' | 'admin';

export interface UserSession {
  userId: string;
  sessionId?: string;
  phone: string;
  roles: UserRole[];
  profileId?: string;
  farmerProfileId?: string;
  providerProfileId?: string;
}

// Request & Booking Lifecycle States
export type ServiceRequestStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'MATCHING'
  | 'STAFF_QUEUE'
  | 'OFFER_WINDOW_OPEN'
  | 'QUOTATIONS_RECEIVED'
  | 'QUOTATION_SELECTED'
  | 'CANCELLED'
  | 'EXPIRED';

export type BookingStatus =
  | 'CONFIRMED'
  | 'AWAITING_PAYMENT'
  | 'PAYMENT_FAILED'
  | 'TRAVEL_READY'
  | 'IN_PROGRESS'
  | 'ARRIVED'
  | 'WORK_STARTED'
  | 'COMPLETION_PENDING_OTP'
  | 'COMPLETED'
  | 'CASH_CLOSED'
  | 'SETTLEMENT_RELEASED'
  | 'CANCELLED'
  | 'DISPUTED'
  | 'REFUND_PENDING'
  | 'REFUNDED';

export type QuotationStatus =
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'SELECTED'
  | 'EXPIRED';

export type QuotationUnit = 'hour' | 'acre' | 'trip';

export type PaymentCondition = 'CASH' | 'ONLINE' | 'WALLET';

export type PaymentMethodType = 'upi' | 'card' | 'netbanking' | 'wallet' | 'cash';

export const ALLOWED_BOOKING_TRANSITIONS: Record<string, BookingStatus[]> = {
  CONFIRMED: ['TRAVEL_READY', 'IN_PROGRESS', 'ARRIVED', 'CANCELLED'],
  AWAITING_PAYMENT: ['CONFIRMED', 'PAYMENT_FAILED', 'CANCELLED'],
  PAYMENT_FAILED: ['AWAITING_PAYMENT', 'CANCELLED'],
  TRAVEL_READY: ['IN_PROGRESS', 'ARRIVED', 'CANCELLED'],
  IN_PROGRESS: ['ARRIVED', 'WORK_STARTED', 'CANCELLED'],
  ARRIVED: ['WORK_STARTED', 'CANCELLED'],
  WORK_STARTED: ['COMPLETION_PENDING_OTP', 'COMPLETED', 'DISPUTED'],
  COMPLETION_PENDING_OTP: ['COMPLETED', 'CASH_CLOSED', 'SETTLEMENT_RELEASED', 'DISPUTED'],
  COMPLETED: ['CASH_CLOSED', 'SETTLEMENT_RELEASED', 'DISPUTED'],
  CASH_CLOSED: [],
  SETTLEMENT_RELEASED: [],
  CANCELLED: ['REFUND_PENDING', 'REFUNDED'],
  DISPUTED: ['REFUND_PENDING', 'SETTLEMENT_RELEASED', 'CASH_CLOSED'],
  REFUND_PENDING: ['REFUNDED'],
  REFUNDED: [],
};

// DTOs
export interface RequestOtpDto {
  phone: string;
}

export interface VerifyOtpDto {
  phone: string;
  otp: string;
  role?: 'farmer' | 'provider';
  fullName?: string;
}

export interface CreateFarmDto {
  farmName: string;
  districtId: string;
  address: string;
  latitude: number;
  longitude: number;
  surveyNumber?: string;
  sizeAcres: number;
  soilType?: string;
}

export interface CreateTractorRequestDto {
  farmId: string;
  serviceId: string;
  scheduledDate: string;
  timeWindow: string;
  estimatedUnits: number;
  unitType: 'hour' | 'acre';
  implementRequired: string;
  soilCondition?: string;
  notes?: string;
}

export interface SubmitQuotationLineDto {
  unit: QuotationUnit;
  quantity: number;
  unitRate: number;
  mobilizationCharge: number;
  materialCharge: number;
  taxAmount?: number;
}

export interface SubmitQuotationDto {
  invitationId: string;
  lines: SubmitQuotationLineDto[];
  providerNote?: string;
  validHours?: number;
}

export interface ReviewQuotationDto {
  decision: 'APPROVED' | 'REJECTED';
  reason: string;
}

export interface SelectQuotationDto {
  paymentCondition: PaymentCondition;
}

export interface VerifyCompletionDto {
  completionOtp: string;
  notes?: string;
}

export interface DirectBookingItemDto {
  id: string;
  name: string;
  nameTe?: string;
  unitRate: number;
  unitType: string;
  quantity: number;
}

export interface DirectBookingDto {
  bookingType: 'tractor' | 'drone' | 'machine' | 'package';
  cropId?: string;
  cropName: string;
  cropNameTe?: string;
  acres: number;
  services: DirectBookingItemDto[];
  scheduledDate: string;
  timeWindow: string;
  farmId?: string;
  address: string;
  notes?: string;
  couponCode?: string;
  paymentMethod: PaymentMethodType;
  paymentRef?: string;
}

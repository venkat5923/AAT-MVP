// Real API Client — NO silent mock fallbacks!
// Handles Bearer JWT injection, single-flight token refresh on 401, and typed errors.

export const API_BASE = (import.meta as any).env?.VITE_API_BASE_URL || '/api/v1';
export const TOKEN_KEY = 'aat_access_token';
export const REFRESH_KEY = 'aat_refresh_token';

export class ApiError extends Error {
  status: number;
  code: string;
  details: Array<{ field?: string; issue: string }>;

  constructor(status: number, code: string, message: string, details: Array<{ field?: string; issue: string }> = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let refreshPromise: Promise<string | null> | null = null;
let onAuthExpired: (() => void) | null = null;
let onBackendStatus: ((healthy: boolean) => void) | null = null;

export function setAuthExpiredHandler(cb: () => void) {
  onAuthExpired = cb;
}

export function setBackendStatusHandler(cb: (healthy: boolean) => void) {
  onBackendStatus = cb;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredTokens(token: string | null, refreshToken?: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
    if (refreshToken !== undefined) {
      if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
      else localStorage.removeItem(REFRESH_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

async function tryRefreshToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const refreshToken = localStorage.getItem(REFRESH_KEY);
      if (!refreshToken) return null;
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      const nextToken = json?.data?.token;
      const nextRefresh = json?.data?.refreshToken;
      if (nextToken) {
        setStoredTokens(nextToken, nextRefresh);
        return nextToken;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

async function request<T = any>(path: string, options: RequestInit = {}, retry = true): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Unable to reach the server. Please check your connection.');
  }

  // Any valid JSON response from the backend proves the server is up
  const contentTypeCheck = res.headers.get('content-type') || '';
  if (contentTypeCheck.includes('application/json') && onBackendStatus) {
    onBackendStatus(true);
  }

  if (res.status === 401 && retry && !path.startsWith('/auth/otp') && path !== '/auth/refresh') {
    const newToken = await tryRefreshToken();
    if (newToken) {
      return request<T>(path, options, false);
    }
    setStoredTokens(null, null);
    if (onAuthExpired) onAuthExpired();
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new ApiError(res.status, 'INVALID_RESPONSE', `Unexpected server response (${res.status}).`);
  }

  const json = await res.json();
  if (!res.ok) {
    const err = json?.error || {};
    throw new ApiError(res.status, err.code || 'API_ERROR', err.message || 'Request failed.', err.details || []);
  }
  return json.data as T;
}

export const api = {
  // Health (derived from API_BASE origin so deployed VITE_API_BASE_URL works cleanly)
  async health(): Promise<{ status: string; database: string }> {
    const cleanBase = String(API_BASE || '').trim();
    const healthUrl = /^https?:\/\//i.test(cleanBase)
      ? `${cleanBase.replace(/\/api\/v1\/?$/, '')}/health`
      : '/health';
    const res = await fetch(healthUrl);
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      throw new ApiError(res.status, 'HEALTH_DOWN', 'API health check failed');
    }
    if (onBackendStatus) onBackendStatus(true);
    return res.json();
  },

  // Auth
  requestOtp: (phone: string) =>
    request<{ message: string; phone: string; expiresInMinutes: number; devOtp?: string }>('/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    }),
  verifyOtp: (payload: {
    phone: string;
    otp: string;
    role?: 'farmer' | 'provider';
    fullName?: string;
    businessName?: string;
    districtId?: string;
    acceptTerms?: boolean;
  }) =>
    request<{ token: string; refreshToken: string; isNewUser: boolean; user: any }>('/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  getMe: () => request<any>('/auth/me'),
  updateMe: (payload: { fullName?: string; preferredLanguage?: 'en' | 'te'; districtId?: string | null }) =>
    request<any>('/auth/me', { method: 'PATCH', body: JSON.stringify(payload) }),
  recordConsent: (consentType: 'TERMS_OF_SERVICE' | 'PRIVACY_POLICY' | 'SMS_ALERTS') =>
    request('/auth/consents', { method: 'POST', body: JSON.stringify({ consentType }) }),

  // Catalog & Search & Weather
  getDistricts: (state?: string, search?: string) => {
    const qs = new URLSearchParams();
    if (state) qs.set('state', state);
    if (search) qs.set('search', search);
    return request<any[]>(`/districts${qs.toString() ? `?${qs}` : ''}`);
  },
  getCrops: (search?: string) =>
    request<any[]>(`/crops${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  getEquipment: (type: string, category?: string, search?: string) => {
    const qs = new URLSearchParams({ type });
    if (category && category !== 'All') qs.set('category', category);
    if (search) qs.set('search', search);
    return request<any[]>(`/equipment?${qs}`);
  },
  getProducts: (store: 'agri' | 'drip', category?: string, search?: string) => {
    const qs = new URLSearchParams({ store });
    if (category && category !== 'All') qs.set('category', category);
    if (search) qs.set('search', search);
    return request<any[]>(`/products?${qs}`);
  },
  search: (q: string) => request<{ equipment: any[]; products: any[]; crops: any[] }>(`/search?q=${encodeURIComponent(q)}`),
  getWeather: (lat = 14.4426, lng = 79.9865, location = 'Nellore, AP') =>
    request<any>(`/weather?lat=${lat}&lng=${lng}&location=${encodeURIComponent(location)}`),
  validateCoupon: (code: string, amount: number) =>
    request<{ code: string; description: string; discountAmount: number; finalAmount: number }>('/coupons/validate', {
      method: 'POST',
      body: JSON.stringify({ code, amount }),
    }),

  // Farms
  getFarms: () => request<any[]>('/farms'),
  createFarm: (data: any) => request<any>('/farms', { method: 'POST', body: JSON.stringify(data) }),
  updateFarm: (id: string, data: any) => request<any>(`/farms/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteFarm: (id: string) => request<any>(`/farms/${id}`, { method: 'DELETE' }),

  // Service Requests (RFQ) & Quotations
  createRequest: (data: any) => request<any>('/requests', { method: 'POST', body: JSON.stringify(data) }),
  getRequests: () => request<any[]>('/requests'),
  getApprovedQuotations: (requestId: string) => request<any[]>(`/requests/${requestId}/quotations`),
  selectQuotation: (quotationId: string, paymentCondition: 'CASH' | 'ONLINE' | 'WALLET') =>
    request<any>(`/quotations/${quotationId}/select`, {
      method: 'POST',
      body: JSON.stringify({ paymentCondition }),
    }),

  // Bookings & Tracking
  getBookings: (status = 'ALL') => request<any[]>(`/bookings?status=${status}`),
  getBooking: (id: string) => request<any>(`/bookings/${id}`),
  createDirectBooking: (data: any) =>
    request<any>('/bookings/direct', { method: 'POST', body: JSON.stringify(data) }),
  cancelBooking: (id: string, reason?: string) =>
    request<any>(`/bookings/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) }),
  getReceipt: (id: string) => request<any>(`/bookings/${id}/receipt`),
  getBookingMessages: (id: string) => request<any[]>(`/bookings/${id}/messages`),
  sendBookingMessage: (id: string, message: string) =>
    request<any>(`/bookings/${id}/messages`, { method: 'POST', body: JSON.stringify({ message }) }),
  updateTripStatus: (id: string, newStatus: string, note?: string) =>
    request<any>(`/bookings/${id}/trip-update`, { method: 'POST', body: JSON.stringify({ newStatus, note }) }),
  verifyCompletionOtp: (id: string, completionOtp: string) =>
    request<any>(`/bookings/${id}/verify-completion`, { method: 'POST', body: JSON.stringify({ completionOtp }) }),

  // Cart & Orders
  getCart: () => request<{ cartId: string; items: any[] }>('/cart'),
  addCartItem: (productId: string, quantity = 1) =>
    request<{ cartId: string; items: any[] }>('/cart/items', { method: 'POST', body: JSON.stringify({ productId, quantity }) }),
  updateCartItem: (productId: string, quantity: number) =>
    request<{ cartId: string; items: any[] }>(`/cart/items/${productId}`, { method: 'PATCH', body: JSON.stringify({ quantity }) }),
  clearCart: () => request<{ cartId: string; items: any[] }>('/cart', { method: 'DELETE' }),
  placeOrder: (payload: { paymentMethod: string; paymentRef?: string; deliveryAddress: string; couponCode?: string }) =>
    request<any>('/orders', { method: 'POST', body: JSON.stringify(payload) }),
  getOrders: () => request<any[]>('/orders'),

  // Wallet & Payments
  getWallet: () => request<{ id: string; balance: number; currency: string; transactions: any[] }>('/wallet'),
  initiateTopup: (amount: number, method: 'upi' | 'card' | 'netbanking') =>
    request<any>('/wallet/topup/initiate', { method: 'POST', body: JSON.stringify({ amount, method }) }),
  verifyTopup: (paymentId: string) =>
    request<any>('/wallet/topup/verify', { method: 'POST', body: JSON.stringify({ paymentId }) }),
  getPaymentMethods: () => request<any>('/payments/methods'),

  // Drip Survey, Support, Uploads, Notifications
  createDripSurvey: (payload: any) => request<any>('/drip/surveys', { method: 'POST', body: JSON.stringify(payload) }),
  getDripSurveys: () => request<any[]>('/drip/surveys'),
  getFarmingTips: () => request<any[]>('/support/tips'),
  createSupportTicket: (payload: any) => request<any>('/support/tickets', { method: 'POST', body: JSON.stringify(payload) }),
  getSupportTickets: () => request<any[]>('/support/tickets'),
  getTicketMessages: (id: string) => request<any[]>(`/support/tickets/${id}/messages`),
  sendTicketMessage: (id: string, message: string) =>
    request<any>(`/support/tickets/${id}/messages`, { method: 'POST', body: JSON.stringify({ message }) }),
  uploadFile: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ id: string; url: string; originalName: string }>('/uploads', { method: 'POST', body: fd });
  },
  getNotifications: () => request<{ notifications: any[]; unreadCount: number }>('/notifications'),
  markNotificationRead: (id: string) => request(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () => request('/notifications/read-all', { method: 'POST' }),

  // Provider Portal
  getProviderDashboard: () => request<any>('/provider/dashboard'),
  setProviderAvailability: (isOnline: boolean) =>
    request<any>('/provider/availability', { method: 'PATCH', body: JSON.stringify({ isOnline }) }),
  getProviderInvitations: (status = 'ALL') => request<any[]>(`/provider/invitations?status=${status}`),
  declineInvitation: (id: string) => request<any>(`/provider/invitations/${id}/decline`, { method: 'POST' }),
  submitQuotation: (invitationId: string, payload: { lines: any[]; providerNote?: string; validHours?: number }) =>
    request<any>(`/provider/invitations/${invitationId}/quotation`, { method: 'POST', body: JSON.stringify(payload) }),

  // Operations & Admin Hub
  getOpsDashboard: () => request<any>('/operations/dashboard'),
  getPriceReviews: (status = 'ALL') => request<any[]>(`/operations/price-reviews?status=${status}`),
  reviewQuotation: (id: string, decision: 'APPROVED' | 'REJECTED', reason: string) =>
    request<any>(`/operations/quotations/${id}/review`, { method: 'POST', body: JSON.stringify({ decision, reason }) }),
  getStaffQueue: () => request<any[]>('/operations/staff-queue'),
  assignStaffQueue: (requestId: string, providerId: string) =>
    request<any>(`/operations/staff-queue/${requestId}/assign`, { method: 'POST', body: JSON.stringify({ providerId }) }),
  getAdminProviders: (kycStatus = 'ALL') => request<any[]>(`/operations/providers?kycStatus=${kycStatus}`),
  updateProviderKyc: (id: string, status: 'VERIFIED' | 'REJECTED' | 'PENDING', reason?: string) =>
    request<any>(`/operations/providers/${id}/kyc`, { method: 'PATCH', body: JSON.stringify({ status, reason }) }),
  getDistrictStatuses: () => request<any[]>('/operations/districts/status'),
  updateDistrictStatus: (payload: { districtId: string; serviceId: string; status: string }) =>
    request<any>('/operations/districts/status', { method: 'PATCH', body: JSON.stringify(payload) }),
  addStoreProduct: (payload: any) => request<any>('/operations/products', { method: 'POST', body: JSON.stringify(payload) }),
  getAuditEvents: () => request<any[]>('/operations/audit-events'),
};

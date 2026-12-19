import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getStoredToken, setAuthExpiredHandler, setBackendStatusHandler, setStoredTokens } from '../api';
import {
  AuthUser,
  BookingDraft,
  CartItem,
  Language,
  NotificationItem,
  getTomorrowDateIso,
} from '../types';

interface Toast {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface AppContextValue {
  authLoading: boolean;
  user: AuthUser | null;
  setSession: (token: string, refreshToken: string, userPayload: any) => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;

  lang: Language;
  toggleLang: () => Promise<void>;
  t: (en: string, te: string) => string;

  cartItems: CartItem[];
  cartCount: number;
  refreshCart: () => Promise<void>;
  addToCart: (productId: string, name: string, quantity?: number) => Promise<void>;
  updateCartQty: (productId: string, quantity: number) => Promise<void>;
  clearCart: () => Promise<void>;

  walletBalance: number;
  refreshWallet: () => Promise<void>;

  notifications: NotificationItem[];
  unreadCount: number;
  refreshNotifications: () => Promise<void>;

  isCartOpen: boolean;
  setIsCartOpen: (v: boolean) => void;
  isNotifOpen: boolean;
  setIsNotifOpen: (v: boolean) => void;

  bookingDraft: BookingDraft;
  setBookingDraft: React.Dispatch<React.SetStateAction<BookingDraft>>;
  resetBookingDraft: () => void;

  showToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
  activeCoupon: string;
  setActiveCoupon: (code: string) => void;
  backendHealthy: boolean;
}

const defaultDraft = (): BookingDraft => ({
  bookingType: 'tractor',
  cropName: 'Paddy / Rice',
  cropNameTe: 'వరిధాన్యం',
  acres: 5.5,
  services: [],
  scheduledDate: getTomorrowDateIso(),
  timeWindow: '08:00 - 12:00',
  address: 'Dundigam Village, Nellore District, Andhra Pradesh',
  notes: '',
  couponCode: '',
});

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [lang, setLang] = useState<Language>(() => {
    try {
      return localStorage.getItem('aat_lang') === 'te' ? 'te' : 'en';
    } catch {
      return 'en';
    }
  });
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [walletBalance, setWalletBalance] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [bookingDraft, setBookingDraft] = useState<BookingDraft>(() => defaultDraft());
  const [activeCoupon, setActiveCoupon] = useState('');
  const [backendHealthy, setBackendHealthy] = useState(true);

  const showToast = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts(prev => [...prev, { id, message, tone }]);
    setTimeout(() => setToasts(prev => prev.filter(x => x.id !== id)), 3800);
  }, []);

  const t = useCallback((en: string, te: string) => (lang === 'te' ? te : en), [lang]);

  const mapMeToUser = (data: any): AuthUser => ({
    id: data.id,
    phone: data.phone,
    roles: data.roles || [],
    profileId: data.farmerProfile?.id || data.providerProfile?.id,
    farmerProfileId: data.farmerProfile?.id,
    providerProfileId: data.providerProfile?.id,
    fullName: data.farmerProfile?.full_name || data.providerProfile?.contact_person || data.phone,
    preferredLanguage: data.farmerProfile?.preferred_language === 'te' ? 'te' : undefined,
    districtId: data.farmerProfile?.district_id,
    districtName: data.farmerProfile?.district_name,
    state: data.farmerProfile?.state,
  });

  const refreshCart = useCallback(async () => {
    if (!getStoredToken()) {
      setCartItems([]);
      return;
    }
    try {
      const data = await api.getCart();
      setCartItems(data.items || []);
    } catch {
      // ignore if offline
    }
  }, []);

  const refreshWallet = useCallback(async () => {
    if (!getStoredToken()) {
      setWalletBalance(0);
      return;
    }
    try {
      const data = await api.getWallet();
      setWalletBalance(Number(data.balance || 0));
    } catch {
      // ignore
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!getStoredToken()) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const data = await api.getNotifications();
      setNotifications(data.notifications || []);
      setUnreadCount(Number(data.unreadCount || 0));
    } catch {
      // ignore
    }
  }, []);

  const refreshUser = useCallback(async () => {
    if (!getStoredToken()) {
      setUser(null);
      return;
    }
    const me = await api.getMe();
    const mapped = mapMeToUser(me);
    setUser(mapped);
    if (mapped.preferredLanguage) {
      setLang(mapped.preferredLanguage);
    }
    await Promise.all([refreshCart(), refreshWallet(), refreshNotifications()]);
  }, [refreshCart, refreshWallet, refreshNotifications]);

  const setSession = useCallback(async (token: string, refreshToken: string) => {
    setStoredTokens(token, refreshToken);
    await refreshUser();
  }, [refreshUser]);

  const logout = useCallback(async () => {
    try {
      if (getStoredToken()) await api.logout();
    } catch {
      // ignore logout network error
    }
    setStoredTokens(null, null);
    setUser(null);
    setCartItems([]);
    setWalletBalance(0);
    setNotifications([]);
    setUnreadCount(0);
    setIsCartOpen(false);
    setIsNotifOpen(false);
    showToast(lang === 'te' ? 'లాగ్ అవుట్ అయ్యారు.' : 'Signed out successfully.', 'info');
  }, [lang, showToast]);

  const toggleLang = useCallback(async () => {
    const next: Language = lang === 'en' ? 'te' : 'en';
    setLang(next);
    try {
      localStorage.setItem('aat_lang', next);
    } catch {
      // ignore
    }
    if (getStoredToken()) {
      try {
        await api.updateMe({ preferredLanguage: next });
      } catch {
        // non-blocking
      }
    }
    showToast(next === 'te' ? 'భాష తెలుగులోకి మార్చబడింది' : 'Language switched to English', 'success');
  }, [lang, showToast]);

  const addToCart = useCallback(async (productId: string, name: string, quantity = 1) => {
    if (!getStoredToken()) {
      showToast('Please sign in to add items to your cart.', 'error');
      return;
    }
    try {
      const data = await api.addCartItem(productId, quantity);
      setCartItems(data.items || []);
      showToast(`${name} added to cart`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Could not add item to cart', 'error');
    }
  }, [showToast]);

  const updateCartQty = useCallback(async (productId: string, quantity: number) => {
    try {
      const data = await api.updateCartItem(productId, Math.max(0, quantity));
      setCartItems(data.items || []);
    } catch (err: any) {
      showToast(err.message || 'Could not update cart', 'error');
    }
  }, [showToast]);

  const clearCart = useCallback(async () => {
    try {
      const data = await api.clearCart();
      setCartItems(data.items || []);
    } catch (err: any) {
      showToast(err.message || 'Could not clear cart', 'error');
    }
  }, [showToast]);

  const resetBookingDraft = useCallback(() => setBookingDraft(defaultDraft()), []);

  useEffect(() => {
    setAuthExpiredHandler(() => {
      setUser(null);
      setCartItems([]);
      setWalletBalance(0);
      setNotifications([]);
      setUnreadCount(0);
    });
    setBackendStatusHandler(healthy => setBackendHealthy(healthy));

    (async () => {
      try {
        await api.health();
        setBackendHealthy(true);
      } catch {
        setBackendHealthy(false);
      }
      if (getStoredToken()) {
        try {
          await refreshUser();
        } catch {
          setStoredTokens(null, null);
          setUser(null);
        }
      }
      setAuthLoading(false);
    })();
  }, [refreshUser]);

  // Auto-retry health check if backend was waking up (e.g. Render free-tier cold start)
  useEffect(() => {
    if (backendHealthy) return;
    const timer = setInterval(() => {
      api.health().then(() => setBackendHealthy(true)).catch(() => null);
    }, 8000);
    return () => clearInterval(timer);
  }, [backendHealthy]);

  const cartCount = cartItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0);

  return (
    <AppContext.Provider
      value={{
        authLoading,
        user,
        setSession,
        refreshUser,
        logout,
        lang,
        toggleLang,
        t,
        cartItems,
        cartCount,
        refreshCart,
        addToCart,
        updateCartQty,
        clearCart,
        walletBalance,
        refreshWallet,
        notifications,
        unreadCount,
        refreshNotifications,
        isCartOpen,
        setIsCartOpen,
        isNotifOpen,
        setIsNotifOpen,
        bookingDraft,
        setBookingDraft,
        resetBookingDraft,
        showToast,
        activeCoupon,
        setActiveCoupon,
        backendHealthy,
      }}
    >
      {children}
      <div className="toasts-stack" aria-live="polite" aria-atomic="true">
        {toasts.map(item => (
          <div key={item.id} className={`toast ${item.tone}`}>
            {item.message}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

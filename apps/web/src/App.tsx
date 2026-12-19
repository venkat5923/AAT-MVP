import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/AppShell';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { DripIrrigationPage } from './pages/DripIrrigationPage';
import { DroneServicesPage } from './pages/DroneServicesPage';
import { TractorBookingPage } from './pages/TractorBookingPage';
import { FarmMachinesPage } from './pages/FarmMachinesPage';
import { CropSelectionPage } from './pages/CropSelectionPage';
import { ServiceSelectionPage } from './pages/ServiceSelectionPage';
import { BookingSummaryPage } from './pages/BookingSummaryPage';
import { PaymentPage } from './pages/PaymentPage';
import { BookingsPage } from './pages/BookingsPage';
import { LiveTrackingPage } from './pages/LiveTrackingPage';
import { AgriStorePage } from './pages/AgriStorePage';
import { OrdersPage } from './pages/OrdersPage';
import { ExpertSupportPage } from './pages/ExpertSupportPage';
import { WalletPage } from './pages/WalletPage';
import { ProfilePage } from './pages/ProfilePage';
import { PaymentMethodsPage } from './pages/PaymentMethodsPage';
import { ProviderPage } from './pages/ProviderPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { LegalPage } from './pages/LegalPage';

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="empty-state" style={{ margin: 32 }}>
          <h2>Something went wrong</h2>
          <p>Please reload the page to continue.</p>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Reload</button>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppRoutes() {
  const { authLoading } = useApp();
  if (authLoading) {
    return (
      <div style={{ padding: 48, textAlign: 'center', color: 'var(--ink-muted)' }}>
        Loading Akanksha Agree Tech...
      </div>
    );
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/drip" element={<DripIrrigationPage />} />
        <Route path="/drone" element={<DroneServicesPage />} />
        <Route path="/tractors" element={<TractorBookingPage />} />
        <Route path="/machines" element={<FarmMachinesPage />} />
        <Route path="/crop-selection" element={<CropSelectionPage />} />
        <Route path="/service-selection" element={<ServiceSelectionPage />} />
        <Route path="/booking-summary" element={<BookingSummaryPage />} />
        <Route path="/payment" element={<PaymentPage />} />
        <Route path="/bookings" element={<BookingsPage />} />
        <Route path="/bookings/:id/tracking" element={<LiveTrackingPage />} />
        <Route path="/store" element={<AgriStorePage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/support" element={<ExpertSupportPage />} />
        <Route path="/wallet" element={<WalletPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/profile/payments" element={<PaymentMethodsPage />} />
        <Route path="/provider" element={<ProviderPage />} />
        <Route path="/admin" element={<AdminDashboardPage />} />
        <Route path="/terms" element={<LegalPage type="terms" />} />
        <Route path="/privacy" element={<LegalPage type="privacy" />} />
        <Route path="/refund-policy" element={<LegalPage type="refund" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppProvider>
          <AppRoutes />
        </AppProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

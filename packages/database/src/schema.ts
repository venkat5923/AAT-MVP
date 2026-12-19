import { DatabaseClient } from './db';
import { logger } from '@aat/observability';

export const SCHEMA_SQL = `
-- 1. users
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  phone TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. roles
CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  description TEXT
);

-- 3. user_roles
CREATE TABLE IF NOT EXISTS user_roles (
  user_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, role_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
);

-- 4. otp_challenges
CREATE TABLE IF NOT EXISTS otp_challenges (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL,
  challenge_hash TEXT NOT NULL,
  attempts_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  expires_at TEXT NOT NULL,
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 5. sessions
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  refresh_token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 6. consents
CREATE TABLE IF NOT EXISTS consents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  consent_type TEXT NOT NULL,
  accepted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ip_address TEXT,
  user_agent TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 7. districts
CREATE TABLE IF NOT EXISTS districts (
  id TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  district_name TEXT NOT NULL,
  district_code TEXT UNIQUE NOT NULL
);

-- 8. farmer_profiles
CREATE TABLE IF NOT EXISTS farmer_profiles (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  preferred_language TEXT NOT NULL DEFAULT 'en',
  district_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (district_id) REFERENCES districts(id) ON DELETE SET NULL
);

-- 9. farms
CREATE TABLE IF NOT EXISTS farms (
  id TEXT PRIMARY KEY,
  farmer_id TEXT NOT NULL,
  farm_name TEXT NOT NULL,
  district_id TEXT NOT NULL,
  address TEXT NOT NULL,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  survey_number TEXT,
  size_acres REAL NOT NULL CHECK(size_acres > 0),
  soil_type TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (farmer_id) REFERENCES farmer_profiles(id) ON DELETE CASCADE,
  FOREIGN KEY (district_id) REFERENCES districts(id)
);

-- 10. provider_profiles
CREATE TABLE IF NOT EXISTS provider_profiles (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  business_name TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  provider_type TEXT NOT NULL DEFAULT 'tractor',
  is_verified INTEGER NOT NULL DEFAULT 0,
  is_online INTEGER NOT NULL DEFAULT 1,
  kyc_status TEXT NOT NULL DEFAULT 'PENDING',
  rating REAL DEFAULT 5.0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 11. services
CREATE TABLE IF NOT EXISTS services (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 12. provider_services
CREATE TABLE IF NOT EXISTS provider_services (
  id TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  base_latitude REAL NOT NULL,
  base_longitude REAL NOT NULL,
  service_radius_km REAL NOT NULL DEFAULT 25.0,
  is_available INTEGER NOT NULL DEFAULT 1,
  capacity INTEGER NOT NULL DEFAULT 1,
  equipment_details TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(provider_id, service_id),
  FOREIGN KEY (provider_id) REFERENCES provider_profiles(id) ON DELETE CASCADE,
  FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
);

-- 13. service_fields
CREATE TABLE IF NOT EXISTS service_fields (
  id TEXT PRIMARY KEY,
  service_id TEXT NOT NULL,
  field_name TEXT NOT NULL,
  field_label TEXT NOT NULL,
  field_type TEXT NOT NULL,
  is_required INTEGER NOT NULL DEFAULT 1,
  options_json TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
);

-- 14. service_area_status
CREATE TABLE IF NOT EXISTS service_area_status (
  id TEXT PRIMARY KEY,
  district_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'BOOKABLE',
  UNIQUE(district_id, service_id),
  FOREIGN KEY (district_id) REFERENCES districts(id) ON DELETE CASCADE,
  FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
);

-- 15. service_requests
CREATE TABLE IF NOT EXISTS service_requests (
  id TEXT PRIMARY KEY,
  farmer_id TEXT NOT NULL,
  farm_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'SUBMITTED',
  scheduled_date TEXT NOT NULL,
  time_window TEXT NOT NULL,
  estimated_units REAL NOT NULL CHECK(estimated_units > 0),
  unit_type TEXT NOT NULL DEFAULT 'acre',
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (farmer_id) REFERENCES farmer_profiles(id) ON DELETE CASCADE,
  FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
  FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
);

-- 16. request_field_values
CREATE TABLE IF NOT EXISTS request_field_values (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  field_name TEXT NOT NULL,
  field_value TEXT NOT NULL,
  FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE
);

-- 17. provider_invitations
CREATE TABLE IF NOT EXISTS provider_invitations (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  distance_km REAL NOT NULL,
  offer_expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(request_id, provider_id),
  FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
  FOREIGN KEY (provider_id) REFERENCES provider_profiles(id) ON DELETE CASCADE
);

-- 18. quotations
CREATE TABLE IF NOT EXISTS quotations (
  id TEXT PRIMARY KEY,
  invitation_id TEXT UNIQUE NOT NULL,
  request_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  total_amount REAL NOT NULL CHECK(total_amount >= 0),
  provider_note TEXT,
  valid_until TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (invitation_id) REFERENCES provider_invitations(id) ON DELETE CASCADE,
  FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
  FOREIGN KEY (provider_id) REFERENCES provider_profiles(id) ON DELETE CASCADE
);

-- 19. quotation_lines
CREATE TABLE IF NOT EXISTS quotation_lines (
  id TEXT PRIMARY KEY,
  quotation_id TEXT NOT NULL,
  unit TEXT NOT NULL,
  quantity REAL NOT NULL CHECK(quantity > 0),
  unit_rate REAL NOT NULL CHECK(unit_rate >= 0),
  mobilization_charge REAL NOT NULL DEFAULT 0 CHECK(mobilization_charge >= 0),
  material_charge REAL NOT NULL DEFAULT 0 CHECK(material_charge >= 0),
  tax_amount REAL NOT NULL DEFAULT 0 CHECK(tax_amount >= 0),
  line_total REAL NOT NULL CHECK(line_total >= 0),
  FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE
);

-- 20. price_reviews
CREATE TABLE IF NOT EXISTS price_reviews (
  id TEXT PRIMARY KEY,
  quotation_id TEXT NOT NULL,
  reviewer_user_id TEXT NOT NULL,
  decision TEXT NOT NULL,
  reason TEXT NOT NULL,
  reviewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE,
  FOREIGN KEY (reviewer_user_id) REFERENCES users(id)
);

-- 21. bookings (supports both RFQ quotation bookings and direct catalog bookings)
CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  request_id TEXT UNIQUE,
  quotation_id TEXT UNIQUE,
  farmer_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  booking_type TEXT NOT NULL DEFAULT 'tractor',
  title TEXT NOT NULL DEFAULT 'Tractor Mechanization',
  title_te TEXT NOT NULL DEFAULT 'ట్రాక్టర్ సేవలు',
  details TEXT NOT NULL DEFAULT '',
  details_te TEXT NOT NULL DEFAULT '',
  scheduled_date TEXT NOT NULL DEFAULT '',
  time_window TEXT NOT NULL DEFAULT '08:00 - 12:00',
  address TEXT NOT NULL DEFAULT '',
  crop_name TEXT,
  acres REAL,
  equipment_plate TEXT,
  eta_minutes INTEGER DEFAULT 20,
  driver_lat REAL,
  driver_lng REAL,
  coupon_code TEXT,
  discount_amount REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'CONFIRMED',
  payment_type TEXT NOT NULL DEFAULT 'CASH',
  payment_status TEXT NOT NULL DEFAULT 'PENDING',
  total_amount REAL NOT NULL CHECK(total_amount >= 0),
  completion_otp_hash TEXT NOT NULL,
  completion_otp_encrypted TEXT,
  completion_otp_attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (request_id) REFERENCES service_requests(id),
  FOREIGN KEY (quotation_id) REFERENCES quotations(id),
  FOREIGN KEY (farmer_id) REFERENCES farmer_profiles(id),
  FOREIGN KEY (provider_id) REFERENCES provider_profiles(id)
);

-- 22. booking_status_history
CREATE TABLE IF NOT EXISTS booking_status_history (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  changed_by_user_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
  FOREIGN KEY (changed_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- 23. audit_events
CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT,
  correlation_id TEXT NOT NULL,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 24. outbox_events
CREATE TABLE IF NOT EXISTS outbox_events (
  id TEXT PRIMARY KEY,
  event_name TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  locked_at TEXT,
  locked_by TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TEXT
);

-- 25. notification_intents
CREATE TABLE IF NOT EXISTS notification_intents (
  id TEXT PRIMARY KEY,
  recipient_phone TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'SMS',
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT
);

-- 26. crops
CREATE TABLE IF NOT EXISTS crops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_te TEXT NOT NULL,
  season TEXT NOT NULL,
  season_te TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'crop',
  is_active INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0
);

-- 27. equipment_catalog (tractors, machines, drone services, booking add-ons)
CREATE TABLE IF NOT EXISTS equipment_catalog (
  id TEXT PRIMARY KEY,
  equipment_type TEXT NOT NULL,
  name TEXT NOT NULL,
  name_te TEXT NOT NULL,
  category TEXT NOT NULL,
  category_te TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  description_te TEXT NOT NULL DEFAULT '',
  hp TEXT,
  implement TEXT,
  with_operator INTEGER NOT NULL DEFAULT 1,
  rate REAL NOT NULL CHECK(rate >= 0),
  unit_label TEXT NOT NULL DEFAULT 'hour',
  unit_label_te TEXT NOT NULL DEFAULT 'గంట',
  rating REAL NOT NULL DEFAULT 4.8,
  trips_completed INTEGER NOT NULL DEFAULT 0,
  tag TEXT,
  icon TEXT NOT NULL DEFAULT 'tractor',
  is_active INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0
);

-- 28. store_products (agri store & drip irrigation products)
CREATE TABLE IF NOT EXISTS store_products (
  id TEXT PRIMARY KEY,
  store_type TEXT NOT NULL,
  name TEXT NOT NULL,
  name_te TEXT NOT NULL,
  category TEXT NOT NULL,
  category_te TEXT NOT NULL DEFAULT '',
  price REAL NOT NULL CHECK(price >= 0),
  unit TEXT NOT NULL,
  unit_te TEXT NOT NULL,
  rating REAL NOT NULL DEFAULT 4.8,
  description TEXT NOT NULL DEFAULT '',
  description_te TEXT NOT NULL DEFAULT '',
  subsidy_eligible INTEGER NOT NULL DEFAULT 0,
  stock_qty INTEGER NOT NULL DEFAULT 100,
  icon TEXT NOT NULL DEFAULT 'package',
  is_active INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0
);

-- 29. carts
CREATE TABLE IF NOT EXISTS carts (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 30. cart_items
CREATE TABLE IF NOT EXISTS cart_items (
  id TEXT PRIMARY KEY,
  cart_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK(quantity > 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(cart_id, product_id),
  FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES store_products(id) ON DELETE CASCADE
);

-- 31. orders
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PLACED',
  subtotal_amount REAL NOT NULL CHECK(subtotal_amount >= 0),
  delivery_fee REAL NOT NULL DEFAULT 0 CHECK(delivery_fee >= 0),
  discount_amount REAL NOT NULL DEFAULT 0 CHECK(discount_amount >= 0),
  total_amount REAL NOT NULL CHECK(total_amount >= 0),
  coupon_code TEXT,
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'PAID',
  delivery_address TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 32. order_items
CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  product_name_te TEXT NOT NULL,
  unit_price REAL NOT NULL CHECK(unit_price >= 0),
  unit TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK(quantity > 0),
  line_total REAL NOT NULL CHECK(line_total >= 0),
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

-- 33. wallet_accounts
CREATE TABLE IF NOT EXISTS wallet_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  balance REAL NOT NULL DEFAULT 0 CHECK(balance >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 34. wallet_transactions
CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY,
  wallet_id TEXT NOT NULL,
  title TEXT NOT NULL,
  title_te TEXT NOT NULL,
  amount REAL NOT NULL CHECK(amount > 0),
  txn_type TEXT NOT NULL,
  category TEXT NOT NULL,
  reference_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (wallet_id) REFERENCES wallet_accounts(id) ON DELETE CASCADE
);

-- 35. payments
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  purpose TEXT NOT NULL,
  reference_id TEXT,
  amount REAL NOT NULL CHECK(amount > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  method TEXT NOT NULL,
  method_ref TEXT,
  status TEXT NOT NULL DEFAULT 'INITIATED',
  provider TEXT NOT NULL DEFAULT 'simulated',
  provider_order_id TEXT,
  provider_payment_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 36. coupons
CREATE TABLE IF NOT EXISTS coupons (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  description TEXT NOT NULL,
  description_te TEXT NOT NULL DEFAULT '',
  discount_type TEXT NOT NULL,
  discount_value REAL NOT NULL CHECK(discount_value > 0),
  max_discount REAL,
  min_order_amount REAL NOT NULL DEFAULT 0,
  applies_to TEXT NOT NULL DEFAULT 'ALL',
  is_active INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT
);

-- 37. coupon_redemptions
CREATE TABLE IF NOT EXISTS coupon_redemptions (
  id TEXT PRIMARY KEY,
  coupon_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  discount_amount REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (coupon_id) REFERENCES coupons(id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 38. drip_surveys
CREATE TABLE IF NOT EXISTS drip_surveys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  farmer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  crop_name TEXT NOT NULL,
  acres REAL NOT NULL CHECK(acres > 0),
  district_id TEXT,
  address TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'REQUESTED',
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 39. farming_tips
CREATE TABLE IF NOT EXISTS farming_tips (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  title_te TEXT NOT NULL,
  summary TEXT NOT NULL,
  summary_te TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  icon TEXT NOT NULL DEFAULT 'leaf',
  display_order INTEGER NOT NULL DEFAULT 0
);

-- 40. uploads
CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 41. support_tickets
CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'query',
  crop_name TEXT,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  photo_url TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 42. support_messages
CREATE TABLE IF NOT EXISTS support_messages (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL,
  sender_role TEXT NOT NULL,
  sender_user_id TEXT,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE
);

-- 43. booking_messages
CREATE TABLE IF NOT EXISTS booking_messages (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL,
  sender_user_id TEXT NOT NULL,
  sender_role TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
);

-- 44. notifications
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  title_te TEXT NOT NULL,
  body TEXT NOT NULL,
  body_te TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'system',
  link_url TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Secondary Indexes
CREATE INDEX IF NOT EXISTS idx_otp_phone_created ON otp_challenges(phone, created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_farms_farmer ON farms(farmer_id);
CREATE INDEX IF NOT EXISTS idx_requests_farmer_status ON service_requests(farmer_id, status);
CREATE INDEX IF NOT EXISTS idx_invitations_provider_status ON provider_invitations(provider_id, status);
CREATE INDEX IF NOT EXISTS idx_quotations_request_status ON quotations(request_id, status);
CREATE INDEX IF NOT EXISTS idx_bookings_farmer_status ON bookings(farmer_id, status);
CREATE INDEX IF NOT EXISTS idx_bookings_provider_status ON bookings(provider_id, status);
CREATE INDEX IF NOT EXISTS idx_outbox_status_retry ON outbox_events(status, retry_count);
CREATE INDEX IF NOT EXISTS idx_products_store_cat ON store_products(store_type, category);
CREATE INDEX IF NOT EXISTS idx_equipment_type ON equipment_catalog(equipment_type);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_wallet_txns_wallet ON wallet_transactions(wallet_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_booking_messages_booking ON booking_messages(booking_id, created_at);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON support_tickets(user_id, created_at);
`;

export async function runMigrations(db: DatabaseClient): Promise<void> {
  logger.info('Applying database schema migrations...');
  const statements = SCHEMA_SQL.split(';')
    .map(s =>
      s
        .split('\n')
        .filter(line => !line.trim().startsWith('--'))
        .join('\n')
        .trim()
    )
    .filter(s => s.length > 0);

  for (const statement of statements) {
    await db.execute(statement);
  }
  logger.info('Database schema migrations applied successfully.', { statements: statements.length });
}

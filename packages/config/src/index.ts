import dotenv from 'dotenv';
import path from 'path';

const workspaceRoot = path.resolve(__dirname, '../../../');

// Load from root .env if available
dotenv.config({ path: path.resolve(workspaceRoot, '.env') });
dotenv.config();

export interface AppConfig {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  webPort: number;
  corsOrigins: string[];
  uploadDir: string;
  weatherApiUrl: string;
  database: {
    type: 'sqlite' | 'postgres';
    url?: string;
    ssl: boolean;
    file: string;
  };
  auth: {
    jwtSecret: string;
    jwtExpiresIn: string;
    refreshTokenExpiresIn: string;
    devOtpAutoApprove: boolean;
    devOtpCode: string;
    otpExpiresInMinutes: number;
    otpMaxAttempts: number;
    otpRateLimitPer5Min: number;
    completionOtpMaxAttempts: number;
  };
  marketplace: {
    providerLimit: number;
    offerWindowMinutes: number;
    defaultProviderRadiusKm: number;
  };
  adapters: {
    paymentGateway: string;
    smsGateway: string;
    mapProvider: string;
  };
}

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

const rawJwtSecret = process.env.JWT_SECRET || '';
const DEFAULT_DEV_SECRET = 'aat_default_dev_secret_key_123456789';
if (isProduction && (!rawJwtSecret || rawJwtSecret === DEFAULT_DEV_SECRET || rawJwtSecret.length < 32)) {
  throw new Error('FATAL: JWT_SECRET must be set to a strong secret (>= 32 chars) in production.');
}

const resolvedDbFile = process.env.DATABASE_FILE
  ? (path.isAbsolute(process.env.DATABASE_FILE)
      ? process.env.DATABASE_FILE
      : path.resolve(workspaceRoot, process.env.DATABASE_FILE))
  : path.resolve(workspaceRoot, 'aat_dev.sqlite');

const resolvedUploadDir = process.env.UPLOAD_DIR
  ? (path.isAbsolute(process.env.UPLOAD_DIR)
      ? process.env.UPLOAD_DIR
      : path.resolve(workspaceRoot, process.env.UPLOAD_DIR))
  : path.resolve(workspaceRoot, 'uploads');

const rawCors = process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000';
const corsOrigins = rawCors
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

export const config: AppConfig = {
  nodeEnv,
  isProduction,
  port: parseInt(process.env.PORT || '4000', 10),
  webPort: parseInt(process.env.WEB_PORT || '3000', 10),
  corsOrigins,
  uploadDir: resolvedUploadDir,
  weatherApiUrl: process.env.WEATHER_API_URL || 'https://api.open-meteo.com/v1/forecast',
  database: {
    type: (process.env.DATABASE_TYPE as 'sqlite' | 'postgres') || (process.env.DATABASE_URL ? 'postgres' : 'sqlite'),
    url: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'true',
    file: resolvedDbFile,
  },
  auth: {
    jwtSecret: rawJwtSecret || DEFAULT_DEV_SECRET,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1h',
    refreshTokenExpiresIn: process.env.REFRESH_TOKEN_EXPIRES_IN || '7d',
    devOtpAutoApprove: !isProduction && process.env.DEV_OTP_AUTO_APPROVE === 'true',
    devOtpCode: process.env.DEV_OTP_CODE || '123456',
    otpExpiresInMinutes: parseInt(process.env.OTP_EXPIRES_IN_MINUTES || '5', 10),
    otpMaxAttempts: parseInt(process.env.OTP_MAX_ATTEMPTS || '3', 10),
    otpRateLimitPer5Min: parseInt(process.env.OTP_RATE_LIMIT_PER_5_MIN || '3', 10),
    completionOtpMaxAttempts: parseInt(process.env.COMPLETION_OTP_MAX_ATTEMPTS || '5', 10),
  },
  marketplace: {
    providerLimit: parseInt(process.env.MATCHING_PROVIDER_LIMIT || '5', 10),
    offerWindowMinutes: parseInt(process.env.OFFER_WINDOW_MINUTES || '60', 10),
    defaultProviderRadiusKm: parseFloat(process.env.DEFAULT_PROVIDER_RADIUS_KM || '25'),
  },
  adapters: {
    paymentGateway: process.env.PAYMENT_GATEWAY_ADAPTER || 'simulated',
    smsGateway: process.env.SMS_GATEWAY_ADAPTER || 'dev_sink',
    mapProvider: process.env.MAP_PROVIDER_ADAPTER || 'haversine_test',
  },
};

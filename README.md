# Akanksha Agree Tech (AAT) — Full-Stack Responsive Platform

**Agricultural Mechanization, Drip Irrigation & Agri Inputs Marketplace**  
Serving **61 Reference Districts** across Andhra Pradesh & Telangana on **mobile, tablet, and desktop**.

---

## Overview

Akanksha Agree Tech (AAT) connects farmers with verified tractor, drone, and heavy-machinery providers, backed by operations price-review gating, an agri inputs store, drip irrigation surveys, wallet payments, and agronomist support:

- **Marketplace Flow:** Farmer Request -> Idempotent Provider Matching -> Itemized Quotation -> Ops Price Review (Approve/Reject) -> Atomic Selection -> Trip Tracking -> Completion OTP Verification
- **Direct Booking Flow:** Crop/Equipment Selection -> Schedule & Coupon (`KISAN20`) -> Payment (`UPI`, `Wallet`, `Card`, `NetBanking`, `Cash`) -> Live Tracking & Chat -> Completion OTP
- **Agri Store & Drip Irrigation:** Catalog filtering (including `Pipes & Fittings`), persistent Cart, Order history, and Free Field Survey requests
- **Partner & Operations:** Provider Portal (availability, invitations, quotes, trip updates, OTP close) & Operations/Admin Hub (real KPIs, revenue chart, price review queue, staff queue, KYC, catalog, district status, audit log)

---

## Quick Start

### 1. Requirements
- **Node.js v22.5+ / v24+** (uses built-in `node:sqlite` in WAL mode with foreign keys enabled — zero native compilation needed; PostgreSQL supported for production via `DATABASE_URL`)
- **npm v9+**

### 2. Install, Build & Migrate
```bash
npm install
npm run build
npm run migrate
npm run seed
```

### 3. Run Development Servers
Runs the Express API (`:4000`), Transactional Outbox Worker, and responsive React + Vite Web App (`:3000`) concurrently:
```bash
npm run dev
```
Open **`http://localhost:3000`**

### 4. Automated Tests
```bash
# Integration E2E tests (61 districts, matching, IDOR guards, atomic booking, OTP close)
npm test

# Live HTTP API QA suite (run while API server is running on port 4000)
npm run test:qa
```

---

## Demo Test Accounts (Local Dev OTP: `123456`)

| Persona | Name | Mobile Phone | Role |
| :--- | :--- | :--- | :--- |
| **Farmer** | Bhanu Kapa | `+919876543210` | 2 farms in Nellore, seeded wallet (`₹2,450`) & bookings |
| **Provider (Tractor)** | Kapa Nani Agri Mechanization | `+919876543211` | Mahindra 575 DI (45 HP) w/ Rotavator |
| **Provider (Drone)** | Bhanu Naidu Drone Agri Services | `+919876543212` | DJI Agras T40 Spraying Drone |
| **Operations Staff** | Ops Hub | `+919876543213` | Price review queue & staff queue |
| **Platform Admin** | System Admin | `+919876543214` | Full ops, KYC, catalog & district controls |

---

## Architecture

- `apps/api` — Express REST API (`/api/v1`) with Helmet, CORS allowlist, rate limiting, Zod validation, JWT + refresh token rotation, session revocation, Multer image uploads, Open-Meteo weather proxy
- `apps/worker` — Transactional outbox processor with optimistic row claiming, dead-letter tracking, notification dispatcher (masked phones), and offer/quotation expiry sweeper
- `apps/web` — Responsive React 18 + React Router + Vite web app (desktop sidebar, tablet rail, mobile bottom tab bar, EN/TE bilingual UI, real API client with zero silent mocks)
- `packages/config` — Centralized validated env & absolute path resolution
- `packages/contracts` — Shared TypeScript DTOs, lifecycle transitions & `DomainError`
- `packages/database` — Dual adapter (`node:sqlite` WAL + `pg` PostgreSQL), 44 tables + 16 indexes, idempotent seeding
- `packages/domain` — Matching engine, pricing, atomic quotation selection, OTP crypto (salted HMAC + AES-256-GCM owner copy), transition guards
- `packages/observability` — Correlation IDs and phone/secret redaction in structured logs

---

## Environment Variables

Copy `.env.example` to `.env`. In production (`NODE_ENV=production`):
- `JWT_SECRET` must be a strong secret (`>= 32` characters)
- `DEV_OTP_AUTO_APPROVE` is automatically disabled
- Set `DATABASE_TYPE=postgres` and `DATABASE_URL` for PostgreSQL
- Set `CORS_ORIGINS` and `VITE_API_BASE_URL` for deployed domains

Health check: `GET http://localhost:4000/health`

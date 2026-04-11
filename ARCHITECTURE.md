# Architecture: Web vs Mobile App - Chennai Finance

## Overview

Your project has **3 separate applications** that work together:

```
┌─────────────────────────────────────────────────────┐
│         Chennai Finance - Complete System           │
├─────────────────────────────────────────────────────┤
│                                                       │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐
│  │   WEB APP    │  │  MOBILE APP  │  │   API SERVER │
│  │  (React)     │  │  (iOS/Android)│  │  (Node.js)   │
│  │  Port: 80    │  │  Standalone  │  │  Port: 4000  │
│  │  Vite Build  │  │  React Native│  │  Database    │
│  └──────────────┘  └──────────────┘  └──────────────┘
│        │                  │                    │
│        └──────────────────┼────────────────────┘
│                           │
│                    All talk to API
│
└─────────────────────────────────────────────────────┘
```

---

## 1. **WEB APPLICATION** (`/apps/web`)

### What It Is
- React.js website for desktop/laptop users
- Runs in a web browser (Chrome, Firefox, Safari, etc.)
- Vite for fast development and bundling

### Technologies
- **Framework**: React 18.3.1
- **Builder**: Vite
- **Styling**: TailwindCSS
- **Package Manager**: pnpm

### Folder Structure
```
apps/web/
├── src/
│   ├── components/      # Reusable React components
│   ├── pages/          # Page components
│   ├── lib/            # Utilities and helpers
│   ├── assets/         # Images, fonts
│   ├── App.tsx         # Main app component
│   └── main.tsx        # Entry point
├── vite.config.ts      # Build configuration
├── tailwind.config.js  # Styling config
├── nginx.conf          # Web server config (used in Docker)
└── Dockerfile          # Container setup for deployment

```

### How to Run Web App Locally
```powershell
cd c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\web
npm install
npm run dev
# Opens on http://localhost:5173
```

### How to Build for Production
```powershell
# Build optimized version
npm run build

# Output location: dist/ folder
# This is what gets served via Nginx in Docker
```

---

## 2. **MOBILE APPLICATION** (`/apps/mobile`)

### What It Is
- Native iOS and Android app
- Built with React Native and Expo
- Installs like any app on your phone
- Can work offline with SQLite database
- Syncs with API when online

### Technologies
- **Framework**: React Native (Expo)
- **Language**: TypeScript
- **Local Database**: SQLite
- **Package Manager**: pnpm

### Folder Structure
```
apps/mobile/
├── app/
│   ├── (tabs)/         # Tab navigation screens
│   ├── loan/           # Loan tracking screens
│   ├── _layout.tsx     # Navigation layout
│   └── index.tsx       # Home screen
├── assets/             # App icons, images
├── lib/
│   ├── config.ts       # API endpoints
│   ├── db.ts           # SQLite setup
│   └── ...
├── services/
│   └── sync.ts         # Data sync with API
├── app.json            # App configuration
├── eas.json            # Build configuration (iOS/Android)
├── package.json
└── tsconfig.json
```

### How to Run Mobile App Locally
```powershell
cd c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\mobile
npm install
npm run dev
# Opens Expo menu, press 'i' for iOS simulator or 'a' for Android
```

### How to Build for iOS (App Store)
```powershell
cd c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\mobile

# Method 1: Using provided script
.\build-ios.bat

# Method 2: Manual command
eas build --platform ios --profile production
```

### How to Build for Android (Play Store)
```powershell
eas build --platform android
```

---

## 3. **API SERVER** (`/apps/api`)

### What It Is
- Backend REST API that both web and mobile apps connect to
- Node.js + TypeScript
- Manages: authentication, data persistence, business logic
- Uses PostgreSQL database

### Technologies
- **Framework**: Node.js + Express (TypeScript)
- **Database**: PostgreSQL 15
- **ORM**: Prisma
- **Auth**: JWT tokens

### Folder Structure
```
apps/api/
├── src/
│   ├── routes/         # API endpoints
│   │   ├── auth.ts     # Login, signup endpoints
│   │   ├── loans.ts    # Loan management
│   │   └── ...
│   ├── validators/     # Input validation
│   ├── lib/
│   │   ├── auth.ts     # Authentication logic
│   │   └── ...
│   ├── index.ts        # Server entry point
├── Dockerfile          # Container setup
├── package.json
└── tsconfig.json
```

### How to Run API Locally
```powershell
cd c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\api
npm install
npm run dev
# Runs on http://localhost:4000
```

### API Endpoints
```
GET    /api/v1/auth/me
POST   /api/v1/auth/login
POST   /api/v1/auth/register
GET    /api/v1/loans
POST   /api/v1/loans
PUT    /api/v1/loans/:id
DELETE /api/v1/loans/:id
```

---

## 4. **SHARED DATABASE** (`/packages/database`)

### What It Is
- Prisma schema for all database models
- Migrations for database changes
- Shared between API, web, and mobile

### Database Tables
```sql
-- User authentication
CREATE TABLE users (
  id UUID PRIMARY KEY,
  email VARCHAR UNIQUE,
  password_hash VARCHAR,
  created_at TIMESTAMP
);

-- Loan tracking
CREATE TABLE loans (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  amount DECIMAL,
  status VARCHAR,
  created_at TIMESTAMP
);

-- And more...
```

---

## How They All Connect

### Data Flow: Web App
```
User inputs data → Web App → API Server → PostgreSQL
                         ↓
                   API returns data
                         ↓
              Web App displays on screen
```

### Data Flow: Mobile App (iOS)
```
User inputs data → Mobile App → API Server → PostgreSQL
                                          ↓
                                  Stores in SQLite locally
                                          ↓
                              Mobile App displays on screen
```

### Data Sync (When offline)
```
Mobile offline → Use local SQLite → No data loss
        ↓
   User comes online
        ↓
    Sync service detects online
        ↓
    Upload local changes to API
        ↓
    Download new data from API
        ↓
    Update local SQLite
```

---

## Environment Configuration

Each app gets configuration from `.env` files:

### Web App Environment (`.env`)
```
VITE_API_URL=http://localhost:4000/api/v1
VITE_APP_NAME=Chennai Finance
```

### Mobile App Environment (`.env`)
```
EXPO_PUBLIC_API_URL=http://localhost:4000/api/v1
EXPO_PUBLIC_APP_NAME=Chennai Finance
```

### API Server Environment (`.env`)
```
DATABASE_URL=postgresql://user:password@localhost:5432/chennai_finance
JWT_SECRET=your-secret-key-here
API_URL=http://localhost:4000
```

---

## Deployment

### Development (Local)
```
npm run dev (each app in its folder)
```

### Production (Docker)
```powershell
cd deploy
docker compose up -d

# Services start:
# - API: http://localhost:4000
# - Web: http://localhost (port 80)
# - PostgreSQL: localhost:5432
```

### iOS App Store
```powershell
$ Build the iOS app (eas build)
$ Submit to App Store (via Apple's Xcode)
$ Goes through review
$ Live on App Store
```

---

## File Locations Summary

| Component | Location | Build Command | Output |
|-----------|----------|----------------|--------|
| **Web** | `apps/web` | `npm run build` | `dist/` folder |
| **Mobile (iOS)** | `apps/mobile` | `eas build -p ios` | `.ipa` file (download from EAS) |
| **Mobile (Android)** | `apps/mobile` | `eas build -p android` | `.apk` file (download from EAS) |
| **API** | `apps/api` | `npm run build` | Docker image |
| **Database** | `packages/database` | `prisma migrate` | Database tables |

---

## Development Workflow

### Making Backend Changes
```powershell
# 1. Modify API code
cd apps/api
# Edit src/routes or validators

# 2. Restart API server
npm run dev

# 3. Test with Web or Mobile app
```

### Making Mobile App Changes
```powershell
# 1. Modify mobile code
cd apps/mobile
# Edit app/ or services/

# 2. Refresh Expo (press 'r' in terminal)
# Changes reflect automatically

# 3. When ready for release, build:
eas build -p ios
```

### Making Web App Changes
```powershell
# 1. Modify web code
cd apps/web
# Edit src/components or pages

# 2. Refresh browser (Vite does this automatically)

# 3. When ready for production:
npm run build
```

---

## Key Differences: Web vs Mobile

| Feature | Web App | Mobile App |
|---------|---------|-----------|
| **Runtime** | Browser | Native OS (iOS/Android) |
| **Installation** | Navigate to URL | Download from App Store |
| **Offline** | Limited | Full support (SQLite) |
| **Performance** | Good | Excellent (native) |
| **Distribution** | URL | App Store / Play Store |
| **Framework** | React (web) | React Native (mobile) |
| **Build Time** | Seconds | 15-30 minutes (EAS) |

---

## Summary

✅ **Web app** = Desktop/laptop in browser  
✅ **Mobile app** = Phone/tablet native app  
✅ **API** = Backend service that both use  
✅ **Database** = PostgreSQL (shared schema)  

**All three need to run** for complete functionality, but can be deployed separately based on your needs.

---

**Project**: Chennai Finance  
**Date**: April 2026  
**Status**: Multi-platform ready for production

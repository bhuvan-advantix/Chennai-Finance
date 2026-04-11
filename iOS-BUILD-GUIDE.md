# iOS Build Guide - Chennai Finance Mobile App

## Quick Start

### For Windows Users
```powershell
cd deploy
.\build-ios.bat
```

### For Mac/Linux Users
```bash
cd deploy
chmod +x build-ios.sh
./build-ios.sh
```

---

## Project Structure

```
deploy/
├── apps/
│   ├── web/              # Website (separate - React/Vite)
│   ├── api/              # Backend API (separate - Node.js/TypeScript)
│   └── mobile/           # iOS/Android App (this is the focus)
├── packages/
│   └── database/         # Shared database layer (Prisma)
└── build-ios.bat         # Windows build script
```

**NOTE**: The website and app are separate:
- **mobile/** = iOS & Android app (Expo/React Native)
- **web/** = Website (React/Vite) - runs on web servers
- **api/** = Backend API server

---

## Prerequisites

Before building the iOS app, ensure you have:

### 1. **Node.js & npm**
```powershell
node --version  # Should be v18 or higher
npm --version
```

### 2. **EAS CLI Account**
```powershell
npm install -g eas-cli
eas login  # Create a free account at https://expo.dev
```

### 3. **Apple Developer Account** (for production builds)
- Required for App Store submission
- Optional for testing builds

---

## Build Types

### 1. **Preview Build** (Recommended for Testing)
- Builds an `.ipa` file for testing
- Can be installed on devices via:
  - Apple Configurator 2
  - TestFlight
  - Ad-hoc distribution
- **No App Store submission needed**
- **Quick to build**

**Build Preview:**
```powershell
cd deploy\apps\mobile
eas build --platform ios --profile preview
```

### 2. **Production Build** (for App Store)
- Official App Store distribution
- Requires Apple Developer Program ($99/year)
- Requires signing certificates
- Must go through Apple review process

**Build Production:**
```powershell
cd deploy\apps\mobile
eas build --platform ios --profile production
```

---

## Step-by-Step Build Instructions

### Step 1: Navigate to Mobile App Directory
```powershell
cd c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\mobile
```

### Step 2: Install Dependencies (if needed)
```powershell
npm install
```

### Step 3: Start the Build
```powershell
# For Preview (recommended for first-time):
eas build --platform ios --profile preview --clear-cache

# OR for Production:
eas build --platform ios --profile production --clear-cache
```

### Step 4: Wait for Build Completion
- The build runs on EAS servers
- Takes typically 15-30 minutes
- You can close your terminal while it builds
- You'll receive an email when complete

### Step 5: Download Your iOS App

**Option A: Via EAS Dashboard**
1. Go to https://dashboard.expo.dev
2. Login with your EAS account
3. Select the "mobile" project
4. Find your completed build
5. Click Download

**For Preview Build (.ipa file):**
- Download the `.ipa` file
- Install using:
  - **Apple Configurator 2** (on Mac)
  - **Xcode** (on Mac)
  - **TestFlight** (if you have Apple ID invited)

**For Production Build:**
- Use Xcode to submit to App Store
- Follow Apple's guidelines for app review

---

## Configuration Details

### app.json (iOS Configuration)
```json
{
  "expo": {
    "ios": {
      "supportsTablet": true,
      "bundleIdentifier": "com.chennaifinance.mobile",
      "infoPlist": {
        "NSLocalNetworkUsageDescription": "Local network for development"
      }
    }
  }
}
```

### eas.json (Build Profiles)
```json
{
  "build": {
    "preview": {
      "distribution": "internal",
      "ios": {
        "simulator": true
      }
    },
    "production": {
      "ios": {
        "image": "latest"
      }
    }
  }
}
```

---

## Troubleshooting

### Build Fails with "EAS Build Agent unavailable"
```powershell
# Try again with a specific image:
eas build --platform ios --profile production --clear-cache --wait
```

### "Bundle identifier is not registered"
- The bundle identifier `com.chennaifinance.mobile` needs to match your Apple Developer account
- Update in `app.json` if needed

### Build Hangs
- Monitor progress on: https://dashboard.expo.dev
- Or check with: `eas build:list`

### Cannot Download Build
1. Verify EAS login: `eas whoami`
2. Check dashboard permissions
3. Ensure sufficient account storage

---

## Getting Your Signed iOS App

### For Testing (Preview Build)
1. Download `.ipa` from dashboard
2. Install on device via:
   - **Mac with Apple Configurator 2:**
     ```
     - Connect iPhone/iPad
     - Drag .ipa to device
     - Accept prompt
     ```
   - **Mac with Xcode:**
     ```
     - Window > Devices and Simulators
     - Connect device > Add app
     - Select .ipa file
     ```

### For App Store (Production Build)
1. Build with production profile
2. Download `.ipa`
3. Use Xcode to submit:
   ```
   - Open your project in Xcode
   - Product > Archive
   - Or upload via Xcode Organizer
   ```

---

## Important Paths

- **Mobile App Source**: `c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\mobile\`
- **Build Scripts**: `c:\Users\advantix-user-002\Downloads\deploy\deploy\`
- **Database Migrations**: `c:\Users\advantix-user-002\Downloads\deploy\deploy\packages\database\prisma\migrations\`
- **API Server**: `c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\api\`
- **Website**: `c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\web\`

---

## App Configuration

**App Name:** Chennai Finance Mobile  
**Package Name:** com.chennaifinance.mobile  
**Platform:** iOS (Apple App Store)  
**Language:** TypeScript / React Native  
**Database:** SQLite (local on device sync)  

---

## Next Steps After Getting iOS App

1. **Install on test devices**
2. **Test all features:**
   - Loan tracking
   - Expense management
   - Data sync with API
   - Offline functionality

3. **Before App Store submission:**
   - Get Apple Developer account ($99/year)
   - Prepare app store screenshots
   - Write privacy policy
   - Build with production profile

---

## Support & Resources

- **Expo Docs**: https://docs.expo.dev
- **EAS Build Docs**: https://docs.expo.dev/eas-update/introduction/
- **React Native**: https://reactnative.dev
- **Troubleshoot EAS**: https://docs.expo.dev/eas-update/deployment/#troubleshootin

---

**Build Date**: April 2026  
**Project**: Chennai Finance  
**Status**: Ready for iOS App Store Distribution

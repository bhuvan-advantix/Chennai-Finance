# iOS Build - Quick Reference

## 📱 Get Your iOS App - 3 Simple Steps

### Step 1: Open PowerShell and Navigate
```powershell
cd c:\Users\advantix-user-002\Downloads\deploy\deploy
```

### Step 2: Run the Build Script
```powershell
.\build-ios.bat
```

### Step 3: Choose Build Type
```
Enter choice (1 or 2): 1
```
Choose **1** for testing, **2** for App Store

---

## ⏱️ Wait Time: 15-30 minutes

Your iOS app is building on EAS servers. You'll get an email when done.

---

## 📥 Download Your iOS App

### Access the Dashboard
🌐 Open: **https://dashboard.expo.dev**

### Steps to Download
1. Login with your EAS credentials
2. Select project: **"mobile"**
3. Find your build with status: ✅ **FINISHED**
4. Click **Download** to get your `.ipa` file

### File Paths After Download

| Step | File |
|------|------|
| 1. Download from EAS | `mobile-<version>.ipa` |
| 2. Save to computer | `c:\Users\advantix-user-002\Downloads\` |
| 3. Install on iPhone | Use Apple Configurator 2 or TestFlight |

---

## 🔧 Installation Methods

### Method 1: Apple Configurator 2 (Recommended for Mac)
```
1. Connect iPhone to Mac
2. Open Apple Configurator 2
3. Drag the .ipa file onto your device
4. Accept any prompts
5. App appears on home screen
```

### Method 2: Xcode (Mac)
```
1. Connect iPhone to Mac
2. Open Xcode
3. Go to: Window → Devices and Simulators
4. Select your device
5. Click "+" and select the .ipa file
6. Wait for installation
7. App appears on home screen
```

### Method 3: TestFlight (iOS Only)
```
1. Email your Apple ID to your developer account
2. Accept TestFlight invite on your iPhone
3. Download app from TestFlight app
4. No .ipa file needed - done automatically
```

---

## ✅ Configuration Done For You

### app.json (FIXED)
```json
✓ Bundle Identifier: com.chennaifinance.mobile
✓ iOS tablet support enabled
✓ Network permissions configured
```

### eas.json (FIXED)
```json
✓ Preview profile for testing
✓ Production profile for App Store
✓ iOS build settings configured
```

### Build Scripts (CREATED)
```
✓ build-ios.bat (Windows)
✓ build-ios.sh (Mac/Linux)
```

---

## 📍 Important File Paths

```
Mobile App Source:     c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\mobile\
Build Scripts:         c:\Users\advantix-user-002\Downloads\deploy\deploy\
Config Files:          
  - eas.json           c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\mobile\eas.json
  - app.json           c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\mobile\app.json
API Server:            c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\api\
Website:               c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\web\
Database:              c:\Users\advantix-user-002\Downloads\deploy\deploy\packages\database\
```

---

## 💻 Commands Cheat Sheet

### Basic Build
```powershell
cd c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\mobile
eas build --platform ios --profile preview
```

### Build with Cache Clear
```powershell
eas build --platform ios --profile production --clear-cache
```

### Check Build Status
```powershell
eas build:list
```

### View Latest Build Logs
```powershell
eas build:view
```

### Run Mobile App Locally (Testing)
```powershell
cd c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\mobile
npm run dev
# Press 'i' for iOS simulator or 'a' for Android
```

---

## 🌐 Web App (Separate from Mobile)

Your project has **BOTH** a mobile app AND a website:

### Website (React/Vite)
```powershell
cd c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\web
npm run dev
# Opens on http://localhost:5173
```

### Mobile App (React Native)
```powershell
cd c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\mobile
npm run dev
# Opens Expo menu
```

They both connect to the same API server and database!

---

## 🚀 After You Get the iOS App

### Testing Checklist
- [ ] App installs without errors
- [ ] Login works
- [ ] Can view loans
- [ ] Can add new loan
- [ ] Can edit existing loan
- [ ] Can delete loan
- [ ] Data syncs with API
- [ ] Works offline (local SQLite)
- [ ] Syncs when back online

### Before App Store Submission
- [ ] Get Apple Developer account ($99/year)
- [ ] Create App Store record
- [ ] Prepare 3-5 screenshots
- [ ] Write privacy policy
- [ ] Set app description
- [ ] Build with production profile
- [ ] Submit for Apple review

---

## ❓ Troubleshooting

### Build Fails?
```powershell
# Try clearing everything:
cd c:\Users\advantix-user-002\Downloads\deploy\deploy\apps\mobile
rm -r node_modules
rm -r .expo
npm install
eas build --platform ios --profile preview --clear-cache
```

### Can't Find Build?
```powershell
# List all your builds:
eas build:list

# See build details:
eas build:view --build-id <ID>
```

### App Won't Install on iPhone?
- Make sure you downloaded the `.ipa` file
- Try Apple Configurator 2 (on Mac) first
- Check iPhone has enough storage
- Trust the developer in iPhone Settings

### Need Help?
- Visit: https://docs.expo.dev
- Dashboard: https://dashboard.expo.dev
- Check build logs in dashboard for errors

---

## 📋 Your App Details

| Detail | Value |
|--------|-------|
| **App Name** | Chennai Finance Mobile |
| **Bundle ID** | com.chennaifinance.mobile |
| **Version** | 1.0.0 |
| **Platform** | iOS (iPhone/iPad) |
| **Type** | Preview (testable) or Production (App Store) |

---

## 🎉 You're Ready!

1. ✅ Configs are fixed
2. ✅ Build scripts are ready
3. ✅ Run: `.\build-ios.bat`
4. ⏳ Wait 15-30 minutes
5. 📥 Download from dashboard
6. 📱 Install on your iPhone
7. 🚀 Test the app
8. (Optional) Submit to App Store

---

**Generated**: April 2026  
**Project**: Chennai Finance  
**Status**: Ready to build iOS app

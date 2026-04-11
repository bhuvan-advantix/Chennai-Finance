#!/bin/bash

# iOS Build Script for Chennai Finance Mobile App
# This script builds the iOS app using EAS CLI

set -e

echo "=========================================="
echo "Building iOS App for Chennai Finance"
echo "=========================================="

# Change to mobile app directory
cd "$(dirname "$0")/apps/mobile"

echo ""
echo "Step 1: Checking dependencies..."
npm list expo eas-cli > /dev/null 2>&1 || npm install

echo ""
echo "Step 2: Cleaning cache..."
rm -rf .expo node_modules/.cache

echo ""
echo "Step 3: Building iOS app..."
echo "Choose build type:"
echo "  1) Preview (internal distribution - for testing)"
echo "  2) Production (App Store distribution)"
read -p "Enter choice (1 or 2): " build_choice

if [ "$build_choice" = "1" ]; then
    echo "Building Preview iOS app..."
    npx eas-cli build --platform ios --profile preview --clear-cache
    BUILD_TYPE="preview"
elif [ "$build_choice" = "2" ]; then
    echo "Building Production iOS app..."
    npx eas-cli build --platform ios --profile production --clear-cache
    BUILD_TYPE="production"
else
    echo "Invalid choice. Defaulting to preview..."
    npx eas-cli build --platform ios --profile preview --clear-cache
    BUILD_TYPE="preview"
fi

echo ""
echo "=========================================="
echo "iOS Build Complete!"
echo "=========================================="
echo ""
echo "Build Type: $BUILD_TYPE"
echo "App Bundle: com.chennaifinance.mobile"
echo ""
echo "Your iOS build is processing on EAS servers."
echo "You can download it from the EAS dashboard:"
echo "  https://dashboard.expo.dev"
echo ""
echo "Next steps:"
echo "  1. Go to https://dashboard.expo.dev"
echo "  2. Select your project: 'mobile'"
echo "  3. Find your completed build"
echo "  4. For Preview: Download the .ipa and open in Apple Configurator or TestFlight"
echo "  5. For Production: Use Xcode to submit to App Store"
echo ""

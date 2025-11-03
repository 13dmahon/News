#!/bin/bash

echo "🔍 REFURBLY HEALTH CHECK"
echo "========================"
echo ""

echo "1. Checking if Refurbly.jsx exists..."
if [ -f ~/News/web/src/components/Refurbly.jsx ]; then
    echo "✅ Refurbly.jsx found"
    echo ""
    echo "Checking for correct onChange handler..."
    if grep -q "onChange={(e) => updateForm('bedrooms', e.target.value)}" ~/News/web/src/components/Refurbly.jsx; then
        echo "✅ Correct input handler found"
    else
        echo "❌ OLD input handler detected - needs update"
        echo "Found:"
        grep "onChange.*bedrooms" ~/News/web/src/components/Refurbly.jsx
    fi
else
    echo "❌ Refurbly.jsx NOT FOUND"
fi

echo ""
echo "2. Checking App.jsx for Refurbly route..."
if [ -f ~/News/web/src/App.jsx ]; then
    if grep -q "import Refurbly" ~/News/web/src/App.jsx; then
        echo "✅ Refurbly imported in App.jsx"
    else
        echo "❌ Refurbly NOT imported in App.jsx"
    fi
    
    if grep -q 'path="/refurbly"' ~/News/web/src/App.jsx; then
        echo "✅ Refurbly route exists"
    else
        echo "❌ Refurbly route NOT found"
    fi
else
    echo "❌ App.jsx NOT FOUND"
fi

echo ""
echo "3. Checking last build..."
if [ -d ~/News/web/dist ]; then
    echo "✅ dist folder exists"
    echo "Last modified:"
    ls -lht ~/News/web/dist | head -5
else
    echo "❌ No dist folder - need to build"
fi

echo ""
echo "4. Checking for CSS issues..."
if [ -f ~/News/web/src/index.css ]; then
    if grep -q "pointer-events: none" ~/News/web/src/index.css; then
        echo "⚠️  WARNING: pointer-events: none found in CSS (could block inputs)"
    else
        echo "✅ No pointer-events issues in index.css"
    fi
    
    if grep -q "user-select: none" ~/News/web/src/index.css; then
        echo "⚠️  WARNING: user-select: none found (could affect text input)"
    else
        echo "✅ No user-select issues"
    fi
fi

echo ""
echo "5. Checking package.json for build script..."
if grep -q '"build":' ~/News/web/package.json; then
    echo "✅ Build script exists"
    grep '"build":' ~/News/web/package.json
else
    echo "❌ No build script found"
fi

echo ""
echo "========================"
echo "Run this to rebuild & deploy:"
echo "cd ~/News/web && npm run build && cd .. && firebase deploy --only hosting"

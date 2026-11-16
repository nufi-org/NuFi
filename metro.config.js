// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require('nativewind/metro');
const path = require('path');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// 1. إضافة امتداد tflite للملفات الثابتة
config.resolver.assetExts = [...config.resolver.assetExts, "tflite"];

// 2. توجيه مكتبة react-native-pager-view إلى البديل الوهمي عند العمل على المتصفح
const originalResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && moduleName === 'react-native-pager-view') {
    return {
      filePath: path.resolve(__dirname, 'src/mocks/react-native-pager-view.web.tsx'),
      type: 'sourceFile',
    };
  }
  if (originalResolveRequest) {
    return originalResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

// 3. دمج إعدادات NativeWind مع التكوين النهائي
module.exports = withNativeWind(config, { input: './global.css' });
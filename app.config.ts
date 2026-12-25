const config = {
  name: "NuFi",
  slug: "nufi", // غيره إلى اسم المشروع الجديد النظيف
  owner: "omarpixel",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./src/assets/images/icon.png",
  scheme: "myapp",
  userInterfaceStyle: "automatic",
  splash: {
    image: "./src/assets/images/splash.png",
    resizeMode: "contain",
    backgroundColor: "#F5C998",
  },
  ios: {
    supportsTablet: false,
    bundleIdentifier: "com.omarpixel.nufi",
    deploymentTarget: "16.4",
    infoPlist: {
      NSCameraUsageDescription:
        "NuFi needs camera access to analyze food photos.",
      NSMicrophoneUsageDescription:
        "NuFi needs microphone access for voice meal input.",
      NSSpeechRecognitionUsageDescription:
        "NuFi uses speech recognition to identify foods from voice.",
    },
  },
  android: {
    package: "com.omarpixel.nufi",
    permissions: [
      "android.permission.CAMERA",
      "android.permission.RECORD_AUDIO",
    ],
    adaptiveIcon: {
      foregroundImage: "./src/assets/images/adaptive-icon.png",
      backgroundColor: "#ffffff",
    },
  },
  web: {
    bundler: "metro",
    output: "static",
    favicon: "./src/assets/images/favicon.png",
  },
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    eas: {
      projectId: "5344a123-0223-4be3-8bbc-efa2364f48f2", // تم وضع الـ ID الجديد الخاص بمشروعك الحالي هنا
    },
  },
  plugins: [
    ["expo-router", { asyncRoutes: false }],
    ["expo-localization", { supportsRTL: true }],
    "expo-font",
    "expo-web-browser",
    [
      "expo-speech-recognition",
      {
        microphonePermission:
          "Allow $(PRODUCT_NAME) to use the microphone.",
        speechRecognitionPermission:
          "Allow $(PRODUCT_NAME) to use speech recognition.",
      },
    ],
  ],
};

export default config;
const config = {
  name: "EatInsight",
  slug: "nutrition-mobile",
  owner: "omarpixel", // <--- تم إضافتها هنا بنجاح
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
    bundleIdentifier: "com.nutrition.mobile",
    deploymentTarget: "16.4",
    infoPlist: {
      NSAppTransportSecurity: { NSAllowsArbitraryLoads: true },
    },
  },
  android: {
    package: "com.nutrition.mobile",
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
      projectId: "b5264290-3561-496d-bf7f-4453f665d469",
    },
  },
  plugins: [
    "expo-router",
    ["expo-localization", { supportsRTL: true }],
    "expo-font",
  ],
};

export default config;
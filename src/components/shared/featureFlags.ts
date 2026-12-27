export type FeatureFlagName =
  | "aiRecommendationsEnabled"
  | "voicePreviewAdvancedEnabled"
  | "dailyTipsMigrationsEnabled"
  | "nutritionLabelLabEnabled";

export type FeatureFlagOverrides = Partial<Record<FeatureFlagName, boolean>>;

const DEFAULT_FLAGS: Record<FeatureFlagName, boolean> = {
  aiRecommendationsEnabled: true,
  voicePreviewAdvancedEnabled: true,
  dailyTipsMigrationsEnabled: true,
  nutritionLabelLabEnabled: false,
};

let runtimeOverrides: FeatureFlagOverrides = {};

const readGlobalOverrides = (): FeatureFlagOverrides => {
  const holder = globalThis as { __NUFI_FEATURE_FLAGS__?: FeatureFlagOverrides };
  if (holder.__NUFI_FEATURE_FLAGS__ && typeof holder.__NUFI_FEATURE_FLAGS__ === "object") {
    return holder.__NUFI_FEATURE_FLAGS__;
  }
  return {};
};

export const getFeatureFlag = (name: FeatureFlagName): boolean => {
  if (typeof runtimeOverrides[name] === "boolean") {
    return runtimeOverrides[name] as boolean;
  }
  const globals = readGlobalOverrides();
  if (typeof globals[name] === "boolean") {
    return globals[name] as boolean;
  }
  if (name === "nutritionLabelLabEnabled" &&
      typeof process !== "undefined" &&
      typeof process.env?.EXPO_PUBLIC_NUTRITION_LABEL_LAB_ENABLED === "string") {
    return process.env.EXPO_PUBLIC_NUTRITION_LABEL_LAB_ENABLED.toLowerCase() === "true";
  }
  return DEFAULT_FLAGS[name];
};

export const getAllFeatureFlags = (): Record<FeatureFlagName, boolean> => ({
  aiRecommendationsEnabled: getFeatureFlag("aiRecommendationsEnabled"),
  voicePreviewAdvancedEnabled: getFeatureFlag("voicePreviewAdvancedEnabled"),
  dailyTipsMigrationsEnabled: getFeatureFlag("dailyTipsMigrationsEnabled"),
  nutritionLabelLabEnabled: getFeatureFlag("nutritionLabelLabEnabled"),
});

export const setFeatureFlagOverrides = (overrides: FeatureFlagOverrides): void => {
  runtimeOverrides = { ...runtimeOverrides, ...overrides };
};

export const resetFeatureFlagOverrides = (): void => {
  runtimeOverrides = {};
};

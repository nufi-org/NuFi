import type {
  AddonAction,
  AddonRenderKind,
  InstalledStandaloneWidget,
} from "@/src/utils/addonManager";
import type {
  CustomizationScreenId,
  WidgetSize,
  WidgetSource,
} from "@/src/store/customizationStore";
import { GRID_COLUMNS } from "@/src/utils/layoutGrid";

export interface WidgetSizing {
  defaultSize: WidgetSize;
  supportedSizes: WidgetSize[];
  resizable: boolean;
  columns?: Partial<Record<WidgetSize, number>>;
  minHeight?: number;
}

export interface WidgetIntegration {
  component: string;
  presentation: "inline" | "floating";
}

export interface CustomizableWidget {
  id: string;
  titleKey: string;
  screenId: CustomizationScreenId;
  capabilityPrefix: string;
  source: WidgetSource;
  deliveryTarget: "standalone_widget" | "embedded_data";
  renderKind: AddonRenderKind;
  sizing: WidgetSizing;
  defaultSize: WidgetSize;
  supportedSizes: WidgetSize[];
  capabilities: string[];
  dataSources: string[];
  actions?: AddonAction[];
  integration?: WidgetIntegration;
  allowMultipleInstances: boolean;
  locked: boolean;
  requiresNetwork?: boolean;
  installedWidget?: InstalledStandaloneWidget;
  targetScreens?: CustomizationScreenId[];
}

export interface WidgetFactoryParams {
  id: string;
  titleKey: string;
  screenId: CustomizationScreenId;
  renderKind: AddonRenderKind;
  component: string;
  defaultSize: WidgetSize;
  supportedSizes: WidgetSize[];
  capabilities: string[];
  dataSources?: string[];
  actions?: AddonAction[];
  presentation?: "inline" | "floating";
  columns?: Partial<Record<WidgetSize, number>>;
  minHeight?: number;
  locked?: boolean;
  targetScreens?: CustomizationScreenId[];
}

export const CUSTOMIZATION_SCREENS = [
  { id: "home", titleKey: "home.HEADER_TITLE" },
  { id: "foods", titleKey: "foods.HEADER_TITLE" },
  { id: "transformation", titleKey: "transformation.HEADER_TITLE" },
  { id: "achievements", titleKey: "achievements.HEADER_TITLE" },
  { id: "profile", titleKey: "profile.HEADER_TITLE" },
] as const satisfies readonly {
  id: CustomizationScreenId;
  titleKey: string;
}[];

const SCREEN_ALIASES: Record<string, string> = {
  nutrition: "foods",
  achivements: "achievements",
};

export const isWidgetSize = (value: unknown): value is WidgetSize =>
  value === "compact" || value === "half" || value === "full";

export const normalizeScreenId = (
  screenId: string | undefined,
): CustomizationScreenId => {
  if (!screenId) return "home";
  const normalizedScreenId = screenId.trim().toLowerCase();
  const normalized = SCREEN_ALIASES[normalizedScreenId] ?? normalizedScreenId;
  return /^[A-Za-z0-9_-]+$/.test(normalized) ? normalized : "home";
};

const defaultColumnSpanForSize = (size: WidgetSize): number =>
  size === "compact" ? 4 : size === "half" ? 10 : GRID_COLUMNS;

export const widget = (params: WidgetFactoryParams): CustomizableWidget => {
  const {
    id,
    titleKey,
    screenId,
    renderKind,
    component,
    defaultSize,
    supportedSizes,
    capabilities,
    dataSources = [],
    actions,
    presentation = "inline",
    columns,
    minHeight,
    locked = false,
    targetScreens,
  } = params;

  return {
    id,
    titleKey,
    screenId,
    capabilityPrefix: id,
    source: "builtin",
    deliveryTarget: "standalone_widget",
    renderKind,
    sizing: {
      defaultSize,
      supportedSizes,
      resizable: supportedSizes.length > 1,
      columns: Object.fromEntries(
        supportedSizes.map((size) => [
          size,
          columns?.[size] ?? defaultColumnSpanForSize(size),
        ]),
      ),
      ...(minHeight !== undefined ? { minHeight } : {}),
    },
    defaultSize,
    supportedSizes,
    capabilities,
    dataSources,
    ...(actions ? { actions } : {}),
    integration: {
      component,
      presentation,
    },
    allowMultipleInstances: false,
    locked,
    targetScreens: targetScreens ?? [screenId],
  };
};

export const BUILT_IN_WIDGETS: CustomizableWidget[] = [
  widget({
    id: "navigation.meal_history",
    titleKey: "navigation.mealHistory",
    screenId: "home",
    renderKind: "action_button",
    component: "home.mealHistory",
    defaultSize: "compact",
    supportedSizes: ["compact"],
    columns: { compact: 2 },
    capabilities: ["nutrition.meals.read"],
    dataSources: ["nutrition.meals"],
    minHeight: 40,
    targetScreens: ["home", "meal_history"],
  }),
  widget({
    id: "addons_store.shortcut",
    titleKey: "addonsStore.title",
    screenId: "home",
    renderKind: "action_button",
    component: "home.addonStore",
    defaultSize: "compact",
    supportedSizes: ["compact"],
    columns: { compact: 2 },
    capabilities: ["settings.addons.open"],
    presentation: "inline",
    minHeight: 40,
    targetScreens: ["home", "addons_store"],
  }),
  widget({
    id: "daily_targets.summary",
    titleKey: "customization.widgets.dailyTargets",
    screenId: "home",
    renderKind: "dynamic_widget",
    component: "home.dailyTargets",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["nutrition.targets.read"],
    dataSources: [
      "nutrition.tdee",
      "nutrition.bmr",
      "nutrition.body_fat",
      "user.goal",
    ],
    minHeight: 112,
  }),
  widget({
    id: "calendar_selector.slider",
    titleKey: "customization.widgets.dateSelector",
    screenId: "home",
    renderKind: "interactive_screen",
    component: "home.dateSelector",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["calendar.selection.write"],
    minHeight: 56,
  }),
  widget({
    id: "calories_summary.overview",
    titleKey: "home.OVERVIEW",
    screenId: "home",
    renderKind: "dynamic_widget",
    component: "home.overview",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["nutrition.summary.read"],
    dataSources: ["nutrition.meals", "nutrition.targets"],
    minHeight: 180,
  }),
  widget({
    id: "nutrition_insights.card",
    titleKey: "customization.widgets.nutritionInsights",
    screenId: "home",
    renderKind: "dynamic_widget",
    component: "home.nutritionInsights",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["nutrition.recommendation.read", "nutrition.summary.read"],
    dataSources: ["nutrition.meals", "nutrition.targets"],
    minHeight: 140,
  }),
  widget({
    id: "meals_tracker.list",
    titleKey: "home.MEALS",
    screenId: "home",
    renderKind: "dynamic_widget",
    component: "home.meals",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["nutrition.meals.read"],
    dataSources: ["nutrition.meals"],
    minHeight: 160,
  }),
  widget({
    id: "water_tracker.overview",
    titleKey: "home.WATER_INTAKE",
    screenId: "home",
    renderKind: "static_widget",
    component: "home.water",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["nutrition.water.read"],
    dataSources: ["nutrition.water"],
    minHeight: 120,
  }),
  widget({
    id: "weight_tracker.selector",
    titleKey: "home.WEIGHT_UPDATE",
    screenId: "profile",
    renderKind: "interactive_screen",
    component: "home.weight",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["health.weight.read", "health.weight.write"],
    dataSources: ["user.weight"],
    minHeight: 128,
    targetScreens: ["home", "profile"],
  }),
  widget({
    id: "daily_tips.cards",
    titleKey: "home.DAILY_TIPS",
    screenId: "home",
    renderKind: "dynamic_widget",
    component: "home.tips",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["wellness.tips.read"],
    dataSources: ["wellness.daily_tips"],
    minHeight: 80,
  }),
  widget({
    id: "voice_input.floating_mic",
    titleKey: "voice.microphone",
    screenId: "home",
    renderKind: "action_button",
    component: "home.voiceInput",
    defaultSize: "compact",
    supportedSizes: ["compact"],
    capabilities: ["voice.capture"],
    dataSources: ["nutrition.food_catalog"],
    presentation: "inline",
    minHeight: 65,
  }),
  widget({
    id: "food_search.input",
    titleKey: "customization.widgets.foodSearch",
    screenId: "foods",
    renderKind: "interactive_screen",
    component: "foods.search",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["nutrition.foods.search"],
    dataSources: ["nutrition.food_catalog"],
    minHeight: 56,
  }),
  widget({
    id: "food_search.results",
    titleKey: "foods.title",
    screenId: "foods",
    renderKind: "dynamic_widget",
    component: "foods.results",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["nutrition.foods.read"],
    dataSources: ["nutrition.food_search"],
    minHeight: 300,
  }),
  widget({
    id: "transformation_tracker.timeline",
    titleKey: "transformation.title",
    screenId: "transformation",
    renderKind: "interactive_screen",
    component: "transformation.timeline",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: [],
    minHeight: 300,
  }),
  widget({
    id: "achievement_tracker.badges",
    titleKey: "achievements.title",
    screenId: "achievements",
    renderKind: "interactive_screen",
    component: "achievements.badges",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: [],
    minHeight: 300,
  }),
  widget({
    id: "profile_summary.details",
    titleKey: "profile.PERSONAL_INFORMATION",
    screenId: "profile",
    renderKind: "static_widget",
    component: "profile.personal",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["profile.read"],
    dataSources: ["user.profile"],
    minHeight: 300,
  }),
  widget({
    id: "settings.dark_mode",
    titleKey: "profile.DARK_MODE",
    screenId: "profile",
    renderKind: "action_button",
    component: "profile.darkMode",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["settings.theme.write"],
    minHeight: 72,
  }),
  widget({
    id: "settings.nutrition_system",
    titleKey: "profile.NUTRITION_SYSTEM",
    screenId: "profile",
    renderKind: "action_button",
    component: "profile.nutritionSystem",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["nutrition.targets.read", "nutrition.targets.write"],
    locked: true,
    minHeight: 72,
  }),
  widget({
    id: "settings.hand_calibration",
    titleKey: "handCalibration.entryTitle",
    screenId: "profile",
    renderKind: "interactive_screen",
    component: "profile.handCalibration",
    defaultSize: "full",
    supportedSizes: ["compact", "half", "full"],
    capabilities: ["hand_calibration.read", "hand_calibration.write"],
    dataSources: ["user.hand_calibration"],
    locked: false,
    minHeight: 72,
  }),
  widget({
    id: "settings.customization",
    titleKey: "profile.CUSTOMIZATION",
    screenId: "profile",
    renderKind: "action_button",
    component: "profile.customization",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["settings.customization.open"],
    locked: true,
    minHeight: 72,
  }),
  widget({
    id: "settings.modes",
    titleKey: "profile.MODES",
    screenId: "profile",
    renderKind: "action_button",
    component: "profile.modes",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["settings.modes.open"],
    locked: true,
    minHeight: 72,
  }),
  widget({
    id: "settings.favorites",
    titleKey: "profile.FAVORITES",
    screenId: "profile",
    renderKind: "action_button",
    component: "profile.favorites",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["settings.favorites.open"],
    locked: true,
    minHeight: 72,
  }),
  widget({
    id: "settings.data_layout",
    titleKey: "profile.DATA_AND_LAYOUT",
    screenId: "profile",
    renderKind: "action_button",
    component: "profile.dataLayout",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["settings.data_layout.open"],
    locked: true,
    minHeight: 72,
  }),
  widget({
    id: "settings.language",
    titleKey: "profile.LANGUAGE",
    screenId: "profile",
    renderKind: "action_button",
    component: "profile.language",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["settings.language.open"],
    locked: true,
    minHeight: 72,
  }),
  widget({
    id: "settings.logout",
    titleKey: "profile.LOGOUT",
    screenId: "profile",
    renderKind: "action_button",
    component: "profile.logout",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["auth.logout"],
    locked: true,
    minHeight: 72,
  }),
  widget({
    id: "nutrition.add_meal",
    titleKey: "home.MEALS",
    screenId: "add_meal",
    renderKind: "action_button",
    component: "home.addMeal",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["nutrition.meals.write"],
    targetScreens: ["home", "add_meal"],
  }),
  widget({
    id: "hydration.add_water",
    titleKey: "home.WATER_INTAKE",
    screenId: "add_water",
    renderKind: "interactive_screen",
    component: "home.addWater",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["nutrition.water.write"],
    targetScreens: ["home", "add_water"],
  }),
  widget({
    id: "nutrition.day_summary",
    titleKey: "home.MEALS",
    screenId: "day_summary",
    renderKind: "dynamic_widget",
    component: "home.daySummary",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["nutrition.summary.read"],
    dataSources: ["nutrition.meals", "nutrition.targets"],
    targetScreens: ["home", "day_summary"],
  }),
  widget({
    id: "recommendation.ai",
    titleKey: "customization.widgets.aiRecommendation",
    screenId: "ai_recommendation",
    renderKind: "dynamic_widget",
    component: "home.aiRecommendation",
    defaultSize: "full",
    supportedSizes: ["full", "half"],
    capabilities: ["nutrition.recommendation.read"],
    dataSources: ["nutrition.meals", "nutrition.targets"],
    targetScreens: ["home", "ai_recommendation"],
  }),
  widget({
    id: "health.measurement",
    titleKey: "customization.widgets.measurement",
    screenId: "measurement",
    renderKind: "interactive_screen",
    component: "profile.measurement",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["health.measurements.read", "health.measurements.write"],
    dataSources: ["user.profile"],
    targetScreens: ["profile", "measurement"],
  }),
  widget({
    id: "nutrition.hand_portion_widget",
    titleKey: "customization.widgets.handPortion",
    screenId: "measurement",
    renderKind: "dynamic_widget",
    component: "measurement.handPortion",
    defaultSize: "full",
    supportedSizes: ["compact", "half", "full"],
    capabilities: ["hand_calibration.read", "nutrition.portions.estimate"],
    dataSources: ["user.hand_calibration", "nutrition.food_catalog"],
    locked: false,
    minHeight: 120,
    targetScreens: ["measurement", "food_detail"],
  }),
  widget({
    id: "health.weight_history",
    titleKey: "customization.widgets.weightHistory",
    screenId: "weight_history",
    renderKind: "dynamic_widget",
    component: "profile.weightHistory",
    defaultSize: "full",
    supportedSizes: ["full", "half"],
    capabilities: ["health.weight.read"],
    dataSources: ["user.weight"],
    targetScreens: ["profile", "weight_history"],
  }),
  widget({
    id: "profile.personal_details",
    titleKey: "profile.PERSONAL_INFORMATION",
    screenId: "personal_details",
    renderKind: "interactive_screen",
    component: "profile.personalDetails",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["profile.read", "profile.write"],
    dataSources: ["user.profile"],
    targetScreens: ["profile", "personal_details"],
  }),
  widget({
    id: "profile.weight_update",
    titleKey: "home.WEIGHT_UPDATE",
    screenId: "weight",
    renderKind: "interactive_screen",
    component: "profile.weightUpdate",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["health.weight.read", "health.weight.write"],
    dataSources: ["user.weight"],
    targetScreens: ["profile", "weight"],
  }),
  widget({
    id: "profile.language",
    titleKey: "profile.LANGUAGE",
    screenId: "language",
    renderKind: "action_button",
    component: "profile.languageScreen",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["settings.language.open"],
    targetScreens: ["profile", "language"],
  }),
  widget({
    id: "food.detail",
    titleKey: "customization.widgets.foodDetail",
    screenId: "food_detail",
    renderKind: "dynamic_widget",
    component: "foods.foodDetail",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["nutrition.foods.read"],
    dataSources: ["nutrition.food_catalog"],
    targetScreens: ["foods", "food_detail"],
  }),
  widget({
    id: "food.nutrition_detail",
    titleKey: "customization.widgets.nutritionDetail",
    screenId: "nutrition_detail",
    renderKind: "dynamic_widget",
    component: "foods.nutritionDetail",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["nutrition.foods.read"],
    dataSources: ["nutrition.food_catalog"],
    targetScreens: ["foods", "nutrition_detail"],
  }),
  widget({
    id: "achievement.detail",
    titleKey: "achievements.title",
    screenId: "achievement_detail",
    renderKind: "interactive_screen",
    component: "achievements.detail",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["achievements.read"],
    dataSources: ["user.achievements"],
    targetScreens: ["achievements", "achievement_detail"],
  }),
  widget({
    id: "transformation.method",
    titleKey: "customization.widgets.transformationMethod",
    screenId: "transformation_method",
    renderKind: "interactive_screen",
    component: "transformation.method",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["transformation.read", "transformation.write"],
    dataSources: ["user.transformation"],
    targetScreens: ["transformation", "transformation_method"],
  }),
  widget({
    id: "onboarding.slides",
    titleKey: "customization.widgets.onboarding",
    screenId: "onboarding",
    renderKind: "interactive_screen",
    component: "onboarding.slides",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["onboarding.write"],
    targetScreens: ["onboarding"],
    locked: true,
  }),
  widget({
    id: "auth.login",
    titleKey: "customization.widgets.login",
    screenId: "login",
    renderKind: "interactive_screen",
    component: "auth.login",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["auth.login"],
    targetScreens: ["login"],
    locked: true,
  }),
  widget({
    id: "auth.register",
    titleKey: "customization.widgets.register",
    screenId: "register",
    renderKind: "interactive_screen",
    component: "auth.register",
    defaultSize: "full",
    supportedSizes: ["full"],
    capabilities: ["auth.register"],
    targetScreens: ["register"],
    locked: true,
  }),
];

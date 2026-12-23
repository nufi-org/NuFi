import {
  getInstalledStandaloneWidgets,
  type AddonAction,
  type AddonRenderKind,
  type InstalledStandaloneWidget,
} from "@/src/utils/addonManager";
import { resolveAddonRenderKind } from "@/src/utils/addonRuntime";
import { normalizeStringArray } from "@/src/utils/arrayUtils";
import type {
  CustomizationScreenId,
  LayoutItem,
  WidgetSource,
  WidgetSize,
} from "@/src/store/customizationStore";
import {
  GRID_COLUMNS,
  GRID_RESOLUTIONS,
  type GridDimensions,
  getWidgetGridSpan,
  normalizeGridLayout,
} from "@/src/utils/layoutGrid";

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

const widget = (
  id: string,
  titleKey: string,
  screenId: CustomizationScreenId,
  renderKind: AddonRenderKind,
  component: string,
  options: {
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
  },
): CustomizableWidget => ({
  id,
  titleKey,
  screenId,
  capabilityPrefix: id,
  source: "builtin",
  deliveryTarget: "standalone_widget",
  renderKind,
  sizing: {
    defaultSize: options.defaultSize,
    supportedSizes: options.supportedSizes,
    resizable: options.supportedSizes.length > 1,
    columns: Object.fromEntries(
      options.supportedSizes.map((size) => [
        size,
        options.columns?.[size] ??
          (size === "compact" ? 4 : size === "half" ? 10 : GRID_COLUMNS),
      ]),
    ),
    ...(options.minHeight !== undefined
      ? { minHeight: options.minHeight }
      : {}),
  },
  defaultSize: options.defaultSize,
  supportedSizes: options.supportedSizes,
  capabilities: options.capabilities,
  dataSources: options.dataSources ?? [],
  ...(options.actions ? { actions: options.actions } : {}),
  integration: {
    component,
    presentation: options.presentation ?? "inline",
  },
  allowMultipleInstances: false,
  locked: options.locked ?? false,
  targetScreens: options.targetScreens ?? [screenId],
});

const builtInWidgets: CustomizableWidget[] = [
  widget(
    "navigation.meal_history",
    "navigation.mealHistory",
    "home",
    "action_button",
    "home.mealHistory",
    {
      defaultSize: "compact",
      supportedSizes: ["compact"],
      columns: { compact: 2 },
      capabilities: ["nutrition.meals.read"],
      dataSources: ["nutrition.meals"],
      minHeight: 40,
      targetScreens: ["home", "meal_history"],
    },
  ),
  widget(
    "addons_store.shortcut",
    "addonsStore.title",
    "home",
    "action_button",
    "home.addonStore",
    {
      defaultSize: "compact",
      supportedSizes: ["compact"],
      columns: { compact: 2 },
      capabilities: ["settings.addons.open"],
      presentation: "inline",
      minHeight: 40,
      targetScreens: ["home", "addons_store"],
    },
  ),
  widget(
    "daily_targets.summary",
    "customization.widgets.dailyTargets",
    "home",
    "dynamic_widget",
    "home.dailyTargets",
    {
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
    },
  ),
  widget(
    "calendar_selector.slider",
    "customization.widgets.dateSelector",
    "home",
    "interactive_screen",
    "home.dateSelector",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["calendar.selection.write"],
      minHeight: 56,
    },
  ),
  widget(
    "calories_summary.overview",
    "home.OVERVIEW",
    "home",
    "dynamic_widget",
    "home.overview",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["nutrition.summary.read"],
      dataSources: ["nutrition.meals", "nutrition.targets"],
      minHeight: 180,
    },
  ),
  widget(
    "nutrition_insights.card",
    "customization.widgets.nutritionInsights",
    "home",
    "dynamic_widget",
    "home.nutritionInsights",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["nutrition.recommendation.read", "nutrition.summary.read"],
      dataSources: ["nutrition.meals", "nutrition.targets"],
      minHeight: 140,
    },
  ),
  widget(
    "meals_tracker.list",
    "home.MEALS",
    "home",
    "dynamic_widget",
    "home.meals",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["nutrition.meals.read"],
      dataSources: ["nutrition.meals"],
      minHeight: 160,
    },
  ),
  widget(
    "water_tracker.overview",
    "home.WATER_INTAKE",
    "home",
    "static_widget",
    "home.water",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["nutrition.water.read"],
      dataSources: ["nutrition.water"],
      minHeight: 120,
    },
  ),
  widget(
    "weight_tracker.selector",
    "home.WEIGHT_UPDATE",
    "profile",
    "interactive_screen",
    "home.weight",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["health.weight.read", "health.weight.write"],
      dataSources: ["user.weight"],
      minHeight: 128,
      targetScreens: ["home", "profile"],
    },
  ),
  widget(
    "daily_tips.cards",
    "home.DAILY_TIPS",
    "home",
    "dynamic_widget",
    "home.tips",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["wellness.tips.read"],
      dataSources: ["wellness.daily_tips"],
      minHeight: 80,
    },
  ),
  widget(
    "voice_input.floating_mic",
    "voice.microphone",
    "home",
    "action_button",
    "home.voiceInput",
    {
      defaultSize: "compact",
      supportedSizes: ["compact"],
      capabilities: ["voice.capture"],
      dataSources: ["nutrition.food_catalog"],
      presentation: "inline",
      minHeight: 65,
    },
  ),
  widget(
    "food_search.input",
    "customization.widgets.foodSearch",
    "foods",
    "interactive_screen",
    "foods.search",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["nutrition.foods.search"],
      dataSources: ["nutrition.food_catalog"],
      minHeight: 56,
    },
  ),
  widget(
    "food_search.results",
    "foods.title",
    "foods",
    "dynamic_widget",
    "foods.results",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["nutrition.foods.read"],
      dataSources: ["nutrition.food_search"],
      minHeight: 300,
    },
  ),
  widget(
    "transformation_tracker.timeline",
    "transformation.title",
    "transformation",
    "interactive_screen",
    "transformation.timeline",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: [],
      minHeight: 300,
    },
  ),
  widget(
    "achievement_tracker.badges",
    "achievements.title",
    "achievements",
    "interactive_screen",
    "achievements.badges",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: [],
      minHeight: 300,
    },
  ),
  widget(
    "profile_summary.details",
    "profile.PERSONAL_INFORMATION",
    "profile",
    "static_widget",
    "profile.personal",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["profile.read"],
      dataSources: ["user.profile"],
      minHeight: 300,
    },
  ),
  widget(
    "settings.dark_mode",
    "profile.DARK_MODE",
    "profile",
    "action_button",
    "profile.darkMode",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["settings.theme.write"],
      minHeight: 72,
    },
  ),
  widget(
    "settings.nutrition_system",
    "profile.NUTRITION_SYSTEM",
    "profile",
    "action_button",
    "profile.nutritionSystem",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["nutrition.targets.read", "nutrition.targets.write"],
      locked: true,
      minHeight: 72,
    },
  ),
  widget(
    "settings.hand_calibration",
    "handCalibration.entryTitle",
    "profile",
    "interactive_screen",
    "profile.handCalibration",
    {
      defaultSize: "full",
      supportedSizes: ["compact", "half", "full"],
      capabilities: ["hand_calibration.read", "hand_calibration.write"],
      dataSources: ["user.hand_calibration"],
      locked: false,
      minHeight: 72,
    },
  ),
  widget(
    "settings.customization",
    "profile.CUSTOMIZATION",
    "profile",
    "action_button",
    "profile.customization",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["settings.customization.open"],
      locked: true,
      minHeight: 72,
    },
  ),
  widget(
    "settings.language",
    "profile.LANGUAGE",
    "profile",
    "action_button",
    "profile.language",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["settings.language.open"],
      locked: true,
      minHeight: 72,
    },
  ),
  widget(
    "settings.logout",
    "profile.LOGOUT",
    "profile",
    "action_button",
    "profile.logout",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["auth.logout"],
      locked: true,
      minHeight: 72,
    },
  ),
  widget(
    "nutrition.add_meal",
    "home.MEALS",
    "add_meal",
    "action_button",
    "home.addMeal",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["nutrition.meals.write"],
      targetScreens: ["home", "add_meal"],
    },
  ),
  widget(
    "hydration.add_water",
    "home.WATER_INTAKE",
    "add_water",
    "interactive_screen",
    "home.addWater",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["nutrition.water.write"],
      targetScreens: ["home", "add_water"],
    },
  ),
  widget(
    "nutrition.day_summary",
    "home.MEALS",
    "day_summary",
    "dynamic_widget",
    "home.daySummary",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["nutrition.summary.read"],
      dataSources: ["nutrition.meals", "nutrition.targets"],
      targetScreens: ["home", "day_summary"],
    },
  ),
  widget(
    "recommendation.ai",
    "customization.widgets.aiRecommendation",
    "ai_recommendation",
    "dynamic_widget",
    "home.aiRecommendation",
    {
      defaultSize: "full",
      supportedSizes: ["full", "half"],
      capabilities: ["nutrition.recommendation.read"],
      dataSources: ["nutrition.meals", "nutrition.targets"],
      targetScreens: ["home", "ai_recommendation"],
    },
  ),
  widget(
    "health.measurement",
    "customization.widgets.measurement",
    "measurement",
    "interactive_screen",
    "profile.measurement",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["health.measurements.read", "health.measurements.write"],
      dataSources: ["user.profile"],
      targetScreens: ["profile", "measurement"],
    },
  ),
  widget(
    "nutrition.hand_portion_widget",
    "customization.widgets.handPortion",
    "measurement",
    "dynamic_widget",
    "measurement.handPortion",
    {
      defaultSize: "full",
      supportedSizes: ["compact", "half", "full"],
      capabilities: ["hand_calibration.read", "nutrition.portions.estimate"],
      dataSources: ["user.hand_calibration", "nutrition.food_catalog"],
      locked: false,
      minHeight: 120,
      targetScreens: ["measurement", "food_detail"],
    },
  ),
  widget(
    "health.weight_history",
    "customization.widgets.weightHistory",
    "weight_history",
    "dynamic_widget",
    "profile.weightHistory",
    {
      defaultSize: "full",
      supportedSizes: ["full", "half"],
      capabilities: ["health.weight.read"],
      dataSources: ["user.weight"],
      targetScreens: ["profile", "weight_history"],
    },
  ),
  widget(
    "profile.personal_details",
    "profile.PERSONAL_INFORMATION",
    "personal_details",
    "interactive_screen",
    "profile.personalDetails",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["profile.read", "profile.write"],
      dataSources: ["user.profile"],
      targetScreens: ["profile", "personal_details"],
    },
  ),
  widget(
    "profile.weight_update",
    "home.WEIGHT_UPDATE",
    "weight",
    "interactive_screen",
    "profile.weightUpdate",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["health.weight.read", "health.weight.write"],
      dataSources: ["user.weight"],
      targetScreens: ["profile", "weight"],
    },
  ),
  widget(
    "profile.language",
    "profile.LANGUAGE",
    "language",
    "action_button",
    "profile.languageScreen",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["settings.language.open"],
      targetScreens: ["profile", "language"],
    },
  ),
  widget(
    "food.detail",
    "customization.widgets.foodDetail",
    "food_detail",
    "dynamic_widget",
    "foods.foodDetail",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["nutrition.foods.read"],
      dataSources: ["nutrition.food_catalog"],
      targetScreens: ["foods", "food_detail"],
    },
  ),
  widget(
    "food.nutrition_detail",
    "customization.widgets.nutritionDetail",
    "nutrition_detail",
    "dynamic_widget",
    "foods.nutritionDetail",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["nutrition.foods.read"],
      dataSources: ["nutrition.food_catalog"],
      targetScreens: ["foods", "nutrition_detail"],
    },
  ),
  widget(
    "achievement.detail",
    "achievements.title",
    "achievement_detail",
    "interactive_screen",
    "achievements.detail",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["achievements.read"],
      dataSources: ["user.achievements"],
      targetScreens: ["achievements", "achievement_detail"],
    },
  ),
  widget(
    "transformation.method",
    "customization.widgets.transformationMethod",
    "transformation_method",
    "interactive_screen",
    "transformation.method",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["transformation.read", "transformation.write"],
      dataSources: ["user.transformation"],
      targetScreens: ["transformation", "transformation_method"],
    },
  ),
  widget(
    "onboarding.slides",
    "customization.widgets.onboarding",
    "onboarding",
    "interactive_screen",
    "onboarding.slides",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["onboarding.write"],
      targetScreens: ["onboarding"],
      locked: true,
    },
  ),
  widget(
    "auth.login",
    "customization.widgets.login",
    "login",
    "interactive_screen",
    "auth.login",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["auth.login"],
      targetScreens: ["login"],
      locked: true,
    },
  ),
  widget(
    "auth.register",
    "customization.widgets.register",
    "register",
    "interactive_screen",
    "auth.register",
    {
      defaultSize: "full",
      supportedSizes: ["full"],
      capabilities: ["auth.register"],
      targetScreens: ["register"],
      locked: true,
    },
  ),
];

const LEGACY_BUILTIN_WIDGET_IDS: Record<string, string> = {
  "home.dailyTargets": "daily_targets.summary",
  "home.overview": "calories_summary.overview",
  "home.meals": "meals_tracker.list",
  "home.tips": "daily_tips.cards",
  "home.water": "water_tracker.overview",
  "home.weight": "weight_tracker.selector",
  "home.dateSelector": "calendar_selector.slider",
  "home.voiceInput": "voice_input.floating_mic",
  "navigation.addon_store": "addons_store.shortcut",
  "foods.search": "food_search.input",
  "foods.results": "food_search.results",
  "transformation.timeline": "transformation_tracker.timeline",
  "achievements.badges": "achievement_tracker.badges",
  "profile.personal": "profile_summary.details",
  "profile.darkMode": "settings.dark_mode",
  "profile.customization": "settings.customization",
  "profile.language": "settings.language",
  "profile.logout": "settings.logout",
};

export const canonicalizeBuiltinWidgetId = (widgetId: string) =>
  LEGACY_BUILTIN_WIDGET_IDS[widgetId] ?? widgetId;

export const normalizeCustomizationScreen = (
  screenId: string | undefined,
): CustomizationScreenId => {
  if (!screenId) return "home";
  const aliases: Record<string, string> = {
    nutrition: "foods",
    achivements: "achievements",
  };
  const normalizedScreenId = screenId.trim().toLowerCase();
  const normalized = aliases[normalizedScreenId] ?? normalizedScreenId;
  return /^[A-Za-z0-9_-]+$/.test(normalized) ? normalized : "home";
};

const isWidgetSize = (value: unknown): value is WidgetSize =>
  value === "compact" || value === "half" || value === "full";

const toAddonWidget = (
  addon: InstalledStandaloneWidget,
): CustomizableWidget => {
  const sourceSizing = addon.sizing;
  const columns: Partial<Record<WidgetSize, number>> = {};
  if (
    sourceSizing?.columns &&
    typeof sourceSizing.columns === "object" &&
    !Array.isArray(sourceSizing.columns)
  ) {
    for (const [size, count] of Object.entries(sourceSizing.columns)) {
      if (
        isWidgetSize(size) &&
        typeof count === "number" &&
        Number.isInteger(count) &&
        count >= 1 &&
        count <= GRID_COLUMNS
      ) {
        columns[size] = count;
      }
    }
  }
  const requestedDefault =
    sourceSizing?.defaultSize ?? addon.defaultSize ?? "full";
  const defaultSize = isWidgetSize(requestedDefault)
    ? requestedDefault
    : "full";
  const requestedSizes =
    sourceSizing?.supportedSizes ?? addon.supportedSizes;
  const supportedSizes = Array.isArray(requestedSizes)
    ? requestedSizes.filter(isWidgetSize)
    : (["compact", "half", "full"] satisfies WidgetSize[]);
  const safeSupportedSizes: WidgetSize[] =
    supportedSizes.length > 0 ? supportedSizes : [defaultSize];
  const resolvedDefault = safeSupportedSizes.includes(defaultSize)
    ? defaultSize
    : safeSupportedSizes[0];
  const targetScreens = addon.targetScreens?.map(
    normalizeCustomizationScreen,
  );
  const placedScreens = Object.keys(addon.screenPlacements ?? {}).map(
    normalizeCustomizationScreen,
  );
  return {
    id: addon.id,
    titleKey: addon.id,
    screenId: normalizeCustomizationScreen(
      addon.defaultScreen ??
        targetScreens?.[0] ??
        placedScreens[0],
    ),
    capabilityPrefix: addon.capabilityPrefix ?? addon.id,
    source: "addon",
    deliveryTarget: "standalone_widget",
    renderKind: resolveAddonRenderKind(addon),
    sizing: {
      defaultSize: resolvedDefault,
      supportedSizes: safeSupportedSizes,
      resizable:
        typeof sourceSizing?.resizable === "boolean"
          ? sourceSizing.resizable
          : safeSupportedSizes.length > 1,
      ...(typeof sourceSizing?.minHeight === "number"
        ? { minHeight: sourceSizing.minHeight }
        : {}),
      ...(Object.keys(columns).length > 0 ? { columns } : {}),
    },
    defaultSize: resolvedDefault,
    supportedSizes: safeSupportedSizes,
    capabilities: normalizeStringArray(addon.capabilities),
    dataSources: normalizeStringArray(addon.dataSources),
    ...(addon.actions ? { actions: addon.actions } : {}),
    allowMultipleInstances: addon.allowMultipleInstances ?? false,
    locked: false,
    requiresNetwork: addon.requiresNetwork,
    installedWidget: addon,
    targetScreens:
      (targetScreens?.length ?? 0) > 0
        ? targetScreens!
        : [normalizeCustomizationScreen(
            addon.defaultScreen ?? placedScreens[0],
          )],
  };
};

export const getBuiltInWidgets = (
  screenId?: string,
): CustomizableWidget[] => {
  const normalized = screenId
    ? normalizeCustomizationScreen(screenId)
    : undefined;
  return builtInWidgets.filter(
    (item) => !normalized || item.screenId === normalized,
  );
};

export const getUnifiedWidgetRegistry = async (
  screenId?: string,
): Promise<CustomizableWidget[]> => {
  const normalized = screenId
    ? normalizeCustomizationScreen(screenId)
    : undefined;
  const installed = Object.values(await getInstalledStandaloneWidgets()).map(
    toAddonWidget,
  );
  const addons = installed.filter((item) => {
    if (!normalized) return true;
    const addon = item.installedWidget;
    const targetScreens = addon?.targetScreens?.map(
      normalizeCustomizationScreen,
    );
    if (targetScreens?.length) return targetScreens.includes(normalized);
    const placedScreens = Object.keys(addon?.screenPlacements ?? {}).map(
      normalizeCustomizationScreen,
    );
    if (placedScreens.length) return placedScreens.includes(normalized);
    return item.screenId === normalized;
  });
  return [...getBuiltInWidgets(normalized), ...addons];
};

export const createDefaultLayout = (
  screenId: string,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): LayoutItem[] => {
  const widgets = getBuiltInWidgets(screenId);
  const widgetMap = new Map(widgets.map((item) => [item.id, item]));
  const items = widgets.map((item, order) => {
    const span = getWidgetGridSpan(item.defaultSize, item.sizing, grid);
    const defaultCol =
      item.id === "addons_store.shortcut"
        ? Math.max(0, grid.columns - span.colSpan)
        : 0;
    return {
      instanceId: `${item.id}:default`,
      widgetId: item.id,
      capabilityPrefix: item.capabilityPrefix,
      source: item.source,
      size: item.defaultSize,
      visible: true,
      order,
      locked: item.locked,
      row: 0,
      col: defaultCol,
      colSpan: span.colSpan,
      rowSpan: span.rowSpan,
      sizing: item.sizing,
      renderKind: item.renderKind,
      capabilities: normalizeStringArray(item.capabilities),
      dataSources: normalizeStringArray(item.dataSources),
      targetScreens: normalizeStringArray(
        item.targetScreens?.length ? item.targetScreens : [item.screenId],
      ),
      integration: item.integration,
    };
  });
  const normalized = normalizeGridLayout(items, widgetMap, grid);
  if (screenId === "home") {
    const micItem = normalized.find(
      (item) => item.widgetId === "voice_input.floating_mic",
    );
    if (micItem) {
      const micSpan = micItem.colSpan ?? 4;
      const micRow = micItem.row ?? 0;
      const hasRowCompanion = normalized.some(
        (item) =>
          item.instanceId !== micItem.instanceId &&
          item.visible &&
          (item.row ?? 0) < micRow + (micItem.rowSpan ?? 1) &&
          (item.row ?? 0) + (item.rowSpan ?? 1) > micRow,
      );
      if (!hasRowCompanion) {
        micItem.col = Math.max(0, grid.columns - micSpan);
      }
    }
  }
  return normalized;
};

export const getWidgetSize = (
  item: Pick<CustomizableWidget, "defaultSize" | "supportedSizes">,
  requestedSize: unknown,
): WidgetSize => {
  if (
    isWidgetSize(requestedSize) &&
    item.supportedSizes.includes(requestedSize)
  ) {
    return requestedSize;
  }
  return item.supportedSizes.includes(item.defaultSize)
    ? item.defaultSize
    : (item.supportedSizes[0] ?? item.defaultSize);
};

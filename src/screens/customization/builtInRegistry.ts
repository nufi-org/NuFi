import {
  getInstalledStandaloneWidgets,
  type AddonAction,
  type AddonRenderKind,
  type InstalledStandaloneWidget,
} from "@/src/utils/addonManager";
import type {
  CustomizationScreenId,
  LayoutItem,
  WidgetSource,
  WidgetSize,
} from "@/src/store/customizationStore";

export interface WidgetSizing {
  defaultSize: WidgetSize;
  supportedSizes: WidgetSize[];
  resizable: boolean;
  columns?: Partial<Record<WidgetSize, 1 | 2>>;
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

export const CUSTOMIZATION_SCREENS: {
  id: CustomizationScreenId;
  titleKey: string;
}[] = [
  { id: "home", titleKey: "home.HEADER_TITLE" },
  { id: "foods", titleKey: "foods.HEADER_TITLE" },
  { id: "transformation", titleKey: "transformation.HEADER_TITLE" },
  { id: "achivements", titleKey: "achievements.HEADER_TITLE" },
  { id: "profile", titleKey: "profile.HEADER_TITLE" },
];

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
    minHeight?: number;
    locked?: boolean;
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
        size === "full" ? 2 : 1,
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
});

const builtInWidgets: CustomizableWidget[] = [
  widget(
    "daily_targets.summary",
    "customization.widgets.dailyTargets",
    "home",
    "dynamic_widget",
    "home.dailyTargets",
    {
      defaultSize: "full",
      supportedSizes: ["half", "full"],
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
    "calories_summary.overview",
    "home.OVERVIEW",
    "home",
    "dynamic_widget",
    "home.overview",
    {
      defaultSize: "full",
      supportedSizes: ["half", "full"],
      capabilities: ["nutrition.summary.read"],
      dataSources: ["nutrition.meals", "nutrition.targets"],
      minHeight: 180,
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
      supportedSizes: ["half", "full"],
      capabilities: ["nutrition.meals.read"],
      dataSources: ["nutrition.meals"],
      minHeight: 160,
    },
  ),
  widget(
    "daily_tips.cards",
    "home.DAILY_TIPS",
    "home",
    "dynamic_widget",
    "home.tips",
    {
      defaultSize: "half",
      supportedSizes: ["compact", "half", "full"],
      capabilities: ["wellness.tips.read"],
      dataSources: ["wellness.daily_tips"],
      minHeight: 80,
    },
  ),
  widget(
    "water_tracker.overview",
    "home.WATER_INTAKE",
    "home",
    "static_widget",
    "home.water",
    {
      defaultSize: "half",
      supportedSizes: ["half", "full"],
      capabilities: ["nutrition.water.read"],
      dataSources: ["nutrition.water"],
      minHeight: 120,
    },
  ),
  widget(
    "weight_tracker.selector",
    "home.WEIGHT_UPDATE",
    "home",
    "interactive_screen",
    "home.weight",
    {
      defaultSize: "half",
      supportedSizes: ["half", "full"],
      capabilities: ["health.weight.read", "health.weight.write"],
      dataSources: ["user.weight"],
      minHeight: 128,
    },
  ),
  widget(
    "activities_tracker.overview",
    "home.ACTIVITIES",
    "home",
    "dynamic_widget",
    "home.activities",
    {
      defaultSize: "half",
      supportedSizes: ["half", "full"],
      capabilities: [],
      minHeight: 120,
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
      presentation: "floating",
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
    "achivements",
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
  "home.activities": "activities_tracker.overview",
  "home.dateSelector": "calendar_selector.slider",
  "home.voiceInput": "voice_input.floating_mic",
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
    achievements: "achivements",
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
  const renderKinds: Record<string, AddonRenderKind> = {
    button: "action_button",
    screen: "interactive_screen",
    dynamic_card: "dynamic_widget",
    widget: "dynamic_widget",
    builtin_component: "static_widget",
  };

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
    renderKind: addon.renderKind ?? renderKinds[addon.type] ?? "static_widget",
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
      ...(sourceSizing?.columns &&
      typeof sourceSizing.columns === "object"
        ? {
            columns: sourceSizing.columns as WidgetSizing["columns"],
          }
        : {}),
    },
    defaultSize: resolvedDefault,
    supportedSizes: safeSupportedSizes,
    capabilities: addon.capabilities ?? [],
    dataSources: addon.dataSources ?? [],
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
): LayoutItem[] =>
  getBuiltInWidgets(screenId).map((item, order) => ({
    instanceId: `${item.id}:default`,
    widgetId: item.id,
    capabilityPrefix: item.capabilityPrefix,
    source: item.source,
    size: item.defaultSize,
    visible: true,
    order,
    locked: item.locked,
  }));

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

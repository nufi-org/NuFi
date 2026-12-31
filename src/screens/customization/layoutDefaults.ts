import { normalizeStringArray } from "@/src/utils/arrayUtils";
import type { LayoutItem, WidgetSize } from "@/src/store/customizationStore";
import {
  GRID_RESOLUTIONS,
  getWidgetGridSpan,
  normalizeGridLayout,
  type GridDimensions,
} from "@/src/utils/layoutGrid";
import { getBuiltInWidgets } from "./registryNormalizer";
import { isWidgetSize, type CustomizableWidget } from "./widgetFactory";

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
  "profile.favorites": "settings.favorites",
  "profile.modes": "settings.modes",
  "profile.dataLayout": "settings.data_layout",
  "profile.language": "settings.language",
  "profile.logout": "settings.logout",
};

export const canonicalizeBuiltinWidgetId = (widgetId: string) =>
  LEGACY_BUILTIN_WIDGET_IDS[widgetId] ?? widgetId;

const buildDefaultLayoutItem = (
  item: CustomizableWidget,
  order: number,
  grid: GridDimensions,
): LayoutItem => {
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
};

const alignFloatingMicItem = (
  items: LayoutItem[],
  grid: GridDimensions,
): void => {
  const micItem = items.find(
    (item) => item.widgetId === "voice_input.floating_mic",
  );
  if (!micItem) return;

  const micSpan = micItem.colSpan ?? 4;
  const micRow = micItem.row ?? 0;
  const micRowEnd = micRow + (micItem.rowSpan ?? 1);
  const hasRowCompanion = items.some(
    (item) =>
      item.instanceId !== micItem.instanceId &&
      item.visible &&
      (item.row ?? 0) < micRowEnd &&
      (item.row ?? 0) + (item.rowSpan ?? 1) > micRow,
  );
  if (!hasRowCompanion) {
    micItem.col = Math.max(0, grid.columns - micSpan);
  }
};

export const createDefaultLayout = (
  screenId: string,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): LayoutItem[] => {
  const widgets = getBuiltInWidgets(screenId);
  const widgetMap = new Map(widgets.map((item) => [item.id, item]));
  const items = widgets.map((item, order) =>
    buildDefaultLayoutItem(item, order, grid),
  );
  const normalized = normalizeGridLayout(items, widgetMap, grid);

  if (screenId === "home") {
    alignFloatingMicItem(normalized, grid);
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

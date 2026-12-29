export type StoreCategoryId = "widgets" | "data_packs" | "modes" | "themes";

export type StoreCategoryDeliveryRole =
  | "standalone_widget"
  | "embedded_data"
  | "operational_mode"
  | "appearance_theme";

export interface StoreCategoryDescriptor {
  id: StoreCategoryId;
  deliveryRole: StoreCategoryDeliveryRole;
  titleKey: string;
  subtitleKey: string;
  emptyKey: string;
  iconName:
    | "grid-outline"
    | "document-text-outline"
    | "options-outline"
    | "color-palette-outline";
  accentColor: string;
  tintBackground: string;
  extensibleCapabilities: readonly string[];
}

export const STORE_CATEGORIES: readonly StoreCategoryDescriptor[] = [
  {
    id: "widgets",
    deliveryRole: "standalone_widget",
    titleKey: "addonsStore.category_widgets_title",
    subtitleKey: "addonsStore.category_widgets_desc",
    emptyKey: "addonsStore.category_widgets_empty",
    iconName: "grid-outline",
    accentColor: "#38BDF8",
    tintBackground: "rgba(56, 189, 248, 0.14)",
    extensibleCapabilities: ["widget", "button", "card", "slot"],
  },
  {
    id: "data_packs",
    deliveryRole: "embedded_data",
    titleKey: "addonsStore.category_data_title",
    subtitleKey: "addonsStore.category_data_desc",
    emptyKey: "addonsStore.category_data_empty",
    iconName: "document-text-outline",
    accentColor: "#34D399",
    tintBackground: "rgba(52, 211, 153, 0.14)",
    extensibleCapabilities: ["data_pack", "food_pack", "text_pack", "nutrition"],
  },
  {
    id: "modes",
    deliveryRole: "operational_mode",
    titleKey: "addonsStore.category_modes_title",
    subtitleKey: "addonsStore.category_modes_desc",
    emptyKey: "addonsStore.category_modes_empty",
    iconName: "options-outline",
    accentColor: "#FBBF24",
    tintBackground: "rgba(251, 191, 36, 0.14)",
    extensibleCapabilities: [
      "mode",
      "workflow",
      "accessibility",
      "health_condition",
      "detailed_view",
      "speed_mode",
    ],
  },
  {
    id: "themes",
    deliveryRole: "appearance_theme",
    titleKey: "addonsStore.category_themes_title",
    subtitleKey: "addonsStore.category_themes_desc",
    emptyKey: "addonsStore.category_themes_empty",
    iconName: "color-palette-outline",
    accentColor: "#E879F9",
    tintBackground: "rgba(232, 121, 249, 0.14)",
    extensibleCapabilities: [
      "theme",
      "appearance",
      "colors",
      "shapes",
      "palette",
    ],
  },
] as const;

export interface StoreCategoryInput {
  id?: string;
  category?: string;
  type?: string;
  domain?: string;
  renderKind?: string;
  deliveryTarget?: "standalone_widget" | "embedded_data";
  capabilities?: readonly string[];
  defaultSize?: unknown;
  supportedSizes?: readonly unknown[];
  defaultScreen?: string;
}

const MODE_KEYWORDS = new Set([
  "mode",
  "modes",
  "app_mode",
  "app-mode",
  "operational_mode",
  "operational-mode",
  "workflow",
  "workflows",
  "accessibility",
  "a11y",
  "health_mode",
  "health_condition",
  "hyper_detailed",
  "detailed_mode",
  "speed_mode",
  "fast_mode",
]);

const THEME_KEYWORDS = new Set([
  "theme",
  "themes",
  "color_theme",
  "color-theme",
  "appearance",
  "colors",
  "color_palette",
  "palette",
  "shape",
  "shapes",
  "shape_pack",
  "style",
  "styles",
  "style_pack",
]);

const toStringMetadataValues = (values: readonly unknown[]): string[] =>
  values.filter((value): value is string => typeof value === "string");

const collectIdPrefix = ({ id }: { id?: string }): string[] => {
  if (!id) return [];
  const [prefix] = id.split(".");
  return prefix ? [prefix] : [];
};

const collectMetadataRawValues = (input: StoreCategoryInput): string[] => [
  ...toStringMetadataValues([input.category, input.type, input.domain]),
  ...collectIdPrefix({ id: input.id }),
  ...toStringMetadataValues(input.capabilities ?? []),
];

const expandMetadataToken = ({ raw }: { raw: string }): string[] => {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return [];
  const parts = normalized.split(/[.\s/]+/).filter(Boolean);
  return [normalized, ...parts];
};

const collectMetadataTokens = (input: StoreCategoryInput): string[] =>
  collectMetadataRawValues(input).flatMap((raw) =>
    expandMetadataToken({ raw }),
  );

const hasMatchingKeyword = (
  tokens: readonly string[],
  keywords: ReadonlySet<string>,
): boolean => tokens.some((token) => keywords.has(token));

const resolveKeywordCategory = (
  tokens: readonly string[],
): StoreCategoryId | null => {
  if (hasMatchingKeyword(tokens, MODE_KEYWORDS)) return "modes";
  if (hasMatchingKeyword(tokens, THEME_KEYWORDS)) return "themes";
  return null;
};

const resolveDeliveryTargetCategory = (
  target?: "standalone_widget" | "embedded_data",
): StoreCategoryId | null => {
  if (target === "standalone_widget") return "widgets";
  if (target === "embedded_data") return "data_packs";
  return null;
};

const WIDGET_RENDER_KINDS = new Set([
  "action_button",
  "static_widget",
  "dynamic_widget",
  "interactive_screen",
]);

const hasWidgetRenderKind = (input: StoreCategoryInput): boolean =>
  WIDGET_RENDER_KINDS.has(input.renderKind ?? "");

const hasWidgetShapeHints = (input: StoreCategoryInput): boolean =>
  [input.defaultSize, input.supportedSizes, input.defaultScreen].some(
    (value) => value !== undefined,
  );

const hasWidgetHints = (input: StoreCategoryInput): boolean =>
  hasWidgetRenderKind(input) || hasWidgetShapeHints(input);

export const resolveStoreCategory = (
  input: StoreCategoryInput,
  resolvedDeliveryTarget?: "standalone_widget" | "embedded_data",
): StoreCategoryId => {
  const keywordCategory = resolveKeywordCategory(collectMetadataTokens(input));
  if (keywordCategory) return keywordCategory;

  const targetCategory = resolveDeliveryTargetCategory(
    resolvedDeliveryTarget ?? input.deliveryTarget,
  );
  if (targetCategory) return targetCategory;
  return hasWidgetHints(input) ? "widgets" : "data_packs";
};

export const getStoreCategoryDescriptor = (
  categoryId: StoreCategoryId,
): StoreCategoryDescriptor =>
  STORE_CATEGORIES.find((category) => category.id === categoryId) ??
  STORE_CATEGORIES[0];

export const countAddonsByCategory = <T extends StoreCategoryInput>(
  items: readonly T[],
  getDeliveryTarget: (
    item: T,
  ) => "standalone_widget" | "embedded_data" = (item) =>
    item.deliveryTarget ?? "embedded_data",
): Record<StoreCategoryId, number> => {
  const counts: Record<StoreCategoryId, number> = {
    widgets: 0,
    data_packs: 0,
    modes: 0,
    themes: 0,
  };

  items.forEach((item) => {
    const categoryId = resolveStoreCategory(item, getDeliveryTarget(item));
    counts[categoryId] += 1;
  });

  return counts;
};

export const filterAddonsByCategory = <T extends StoreCategoryInput>(
  items: readonly T[],
  selectedCategory: StoreCategoryId | null,
  getDeliveryTarget: (
    item: T,
  ) => "standalone_widget" | "embedded_data" = (item) =>
    item.deliveryTarget ?? "embedded_data",
): T[] => {
  if (!selectedCategory) return [...items];
  return items.filter(
    (item) =>
      resolveStoreCategory(item, getDeliveryTarget(item)) === selectedCategory,
  );
};

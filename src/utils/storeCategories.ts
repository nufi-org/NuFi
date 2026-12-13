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

const collectMetadataTokens = (input: StoreCategoryInput): string[] => {
  const rawValues: string[] = [];
  if (typeof input.category === "string") rawValues.push(input.category);
  if (typeof input.type === "string") rawValues.push(input.type);
  if (typeof input.domain === "string") rawValues.push(input.domain);
  if (typeof input.id === "string") {
    const [prefix] = input.id.split(".");
    if (prefix) rawValues.push(prefix);
  }
  if (Array.isArray(input.capabilities)) {
    input.capabilities.forEach((cap) => {
      if (typeof cap === "string") rawValues.push(cap);
    });
  }

  const tokens: string[] = [];
  rawValues.forEach((raw) => {
    const normalized = raw.trim().toLowerCase();
    if (!normalized) return;
    tokens.push(normalized);
    normalized.split(/[.\s/]+/).forEach((part) => {
      if (part) tokens.push(part);
    });
  });
  return tokens;
};

const hasMatchingKeyword = (
  tokens: readonly string[],
  keywords: ReadonlySet<string>,
): boolean => tokens.some((token) => keywords.has(token));

export const resolveStoreCategory = (
  input: StoreCategoryInput,
  resolvedDeliveryTarget?: "standalone_widget" | "embedded_data",
): StoreCategoryId => {
  const tokens = collectMetadataTokens(input);

  if (hasMatchingKeyword(tokens, MODE_KEYWORDS)) {
    return "modes";
  }

  if (hasMatchingKeyword(tokens, THEME_KEYWORDS)) {
    return "themes";
  }

  const target = resolvedDeliveryTarget ?? input.deliveryTarget;
  if (target === "standalone_widget") {
    return "widgets";
  }
  if (target === "embedded_data") {
    return "data_packs";
  }

  if (
    input.renderKind === "action_button" ||
    input.renderKind === "static_widget" ||
    input.renderKind === "dynamic_widget" ||
    input.renderKind === "interactive_screen" ||
    input.defaultSize !== undefined ||
    input.supportedSizes !== undefined ||
    input.defaultScreen !== undefined
  ) {
    return "widgets";
  }

  return "data_packs";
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

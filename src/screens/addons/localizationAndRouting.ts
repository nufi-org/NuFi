import type { TFunction } from "i18next";
import {
  normalizeAddonScreenId,
  resolveAddonDeliveryTarget,
  type AddonCatalogEntry,
  type AddonDefinition,
  type AddonDeliveryTarget,
  type AddonTranslation,
} from "../../utils/addonManager";

export type StoreAddon = Partial<AddonDefinition> &
  AddonCatalogEntry & {
    definitionAvailable: boolean;
    sizeBytes?: number;
  };

export interface StoreLabels {
  requiresNetwork: string;
  offlineUnavailable: string;
  download: string;
  update: string;
  delete: string;
  installed: string;
  installedVersion: string;
  quickAdd: string;
  addedToScreen: string;
  retry: string;
  hide: string;
  remove: string;
  renderError: string;
  infoMark: string;
  detailsButtonA11y: (name: string) => string;
  imageA11y: (name: string) => string;
  progress: (value: number) => string;
}

const SCREEN_DESTINATION_ROUTES = {
  foods: "/(auth)/(tabs)/(foods)",
  achievements: "/(auth)/(tabs)/(achievements)",
  transformation: "/(auth)/(tabs)/(transformation)",
  profile: "/(auth)/(tabs)/(profile)",
  home: "/(auth)/(tabs)/(home)",
} as const;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const getDeliveryTarget = (addon: StoreAddon): AddonDeliveryTarget =>
  resolveAddonDeliveryTarget(addon);

export const getAddonScreenDestination = (screenId: string) => {
  const normalizedScreenId = normalizeAddonScreenId(screenId);
  const route =
    normalizedScreenId in SCREEN_DESTINATION_ROUTES
      ? SCREEN_DESTINATION_ROUTES[
          normalizedScreenId as keyof typeof SCREEN_DESTINATION_ROUTES
        ]
      : SCREEN_DESTINATION_ROUTES.home;
  return {
    screenId: normalizedScreenId,
    route,
  };
};

const getOrderedTranslationBundles = (
  addon: StoreAddon,
  language: string,
  includeExtraValues = false,
): unknown[] => {
  const translations = addon.translations ?? {};
  const languageCode = language.toLowerCase().split("-")[0];
  const primary = [
    translations[language],
    translations[languageCode],
    translations.en,
    translations.ar,
  ];
  return includeExtraValues
    ? [...primary, ...Object.values(translations)]
    : primary;
};

export const findLocalizedText = (
  value: unknown,
): AddonTranslation | undefined => {
  if (!isRecord(value)) return undefined;
  if (
    typeof value.title === "string" ||
    typeof value.description === "string"
  ) {
    return {
      ...(typeof value.title === "string" ? { title: value.title } : {}),
      ...(typeof value.description === "string"
        ? { description: value.description }
        : {}),
    };
  }
  for (const nestedValue of Object.values(value)) {
    const localizedText = findLocalizedText(nestedValue);
    if (localizedText) return localizedText;
  }
  return undefined;
};

export const findLocalizedValue = (
  value: unknown,
  key: string,
): string | undefined => {
  if (!isRecord(value)) return undefined;
  if (typeof value[key] === "string") return value[key] as string;
  for (const nestedValue of Object.values(value)) {
    const localizedValue = findLocalizedValue(nestedValue, key);
    if (localizedValue) return localizedValue;
  }
  return undefined;
};

export const getAddonMessage = (
  addon: StoreAddon,
  key: string,
  language: string,
): string | undefined => {
  for (const bundle of getOrderedTranslationBundles(addon, language)) {
    const message = findLocalizedValue(bundle, key);
    if (message) return message;
  }
  return undefined;
};

export const resolveAddonItemCount = (addon: StoreAddon): number | undefined => {
  const config = addon.config;
  if (!isRecord(config)) return undefined;
  if (typeof config.count === "number" && Number.isFinite(config.count)) {
    return config.count;
  }
  for (const value of Object.values(config)) {
    if (Array.isArray(value)) return value.length;
  }
  return undefined;
};

const formatLocalizedDescription = (
  rawDescription: string,
  addon: StoreAddon,
): string => {
  const count = resolveAddonItemCount(addon);
  const withCount =
    count !== undefined
      ? rawDescription.replace(/\{\{\s*count\s*\}\}/g, String(count))
      : rawDescription;
  if (!isRecord(addon.config)) return withCount;
  const configRecord = addon.config;
  const addonRecord = addon as Record<string, unknown>;
  return withCount.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    const val = configRecord[key] ?? addonRecord[key];
    return val !== undefined ? String(val) : `{{${key}}}`;
  });
};

export const getLocalizedText = (addon: StoreAddon, language: string) => {
  const candidates = getOrderedTranslationBundles(addon, language, true)
    .map(findLocalizedText)
    .filter((translation): translation is AddonTranslation => translation !== undefined);

  const rawDescription =
    candidates.find((translation) => translation.description)?.description ??
    (typeof addon.description === "string" ? addon.description : "");
  const directTitle =
    (typeof addon.title === "string" && addon.title.trim()) ||
    (typeof addon.name === "string" && addon.name.trim()) ||
    undefined;

  return {
    title:
      candidates.find((translation) => translation.title)?.title ??
      directTitle ??
      addon.id,
    description: formatLocalizedDescription(rawDescription, addon),
  };
};

export const buildStoreLabels = (t: TFunction): StoreLabels => ({
  requiresNetwork: t("addonsStore.requires_network"),
  offlineUnavailable: t("addonsStore.details_unavailable"),
  download: t("addonsStore.download_btn"),
  update: t("addonsStore.update_btn"),
  delete: t("addonsStore.delete_btn"),
  installed: t("addonsStore.installed"),
  installedVersion: t("addonsStore.installed_version"),
  quickAdd: t("addonsStore.quick_add"),
  addedToScreen: t("addonsStore.added_to_screen"),
  retry: t("addonsStore.retry"),
  hide: t("addonsStore.hide"),
  remove: t("addonsStore.delete_btn"),
  renderError: t("addonsStore.render_error"),
  infoMark: t("addonsStore.info_mark"),
  detailsButtonA11y: (name: string) =>
    t("addonsStore.details_button_a11y", { name }),
  imageA11y: (name: string) => t("addonsStore.item_image_a11y", { name }),
  progress: (value: number) =>
    t("addonsStore.progress_display", { progress: value }),
});

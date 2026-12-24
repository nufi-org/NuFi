export const ADDON_RENDER_KINDS = [
  "action_button",
  "static_widget",
  "dynamic_widget",
  "interactive_screen",
] as const;
export type AddonRenderKind = (typeof ADDON_RENDER_KINDS)[number];

export const ADDON_ACTION_TYPES = [
  "open_store",
  "navigate",
  "refresh",
  "open_url",
] as const;
export type AddonActionType = (typeof ADDON_ACTION_TYPES)[number];

export const ADDON_DELIVERY_TARGETS = [
  "standalone_widget",
  "embedded_data",
] as const;
export type AddonDeliveryTarget = (typeof ADDON_DELIVERY_TARGETS)[number];

export const ADDON_SIZES = ["compact", "half", "full"] as const;
export type AddonSize = (typeof ADDON_SIZES)[number];

export type AddonId = string;
export type AddonSchemaVersion = string | number;

export const ADDON_ID_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9_-]*\.[A-Za-z0-9][A-Za-z0-9._-]*$/;
export const ADDON_SCREEN_PATTERN = /^[A-Za-z0-9_-]+$/;
export const ADDON_CAPABILITY_PATTERN = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/;

const isUnionMember = <T extends readonly string[]>(
  values: T,
  value: unknown,
): value is T[number] =>
  typeof value === "string" && values.some((candidate) => candidate === value);

export const isAddonRenderKind = (
  value: unknown,
): value is AddonRenderKind => isUnionMember(ADDON_RENDER_KINDS, value);

export const isAddonActionType = (
  value: unknown,
): value is AddonActionType => isUnionMember(ADDON_ACTION_TYPES, value);

export const isAddonDeliveryTarget = (
  value: unknown,
): value is AddonDeliveryTarget => isUnionMember(ADDON_DELIVERY_TARGETS, value);

export const isAddonSize = (value: unknown): value is AddonSize =>
  isUnionMember(ADDON_SIZES, value);

export const isAddonSchemaVersion = (
  value: unknown,
): value is AddonSchemaVersion =>
  (typeof value === "string" && value.trim().length > 0) ||
  (typeof value === "number" &&
    Number.isInteger(value) &&
    Number.isFinite(value) &&
    value > 0);

export const VAULT_FIELDS = [
  "TOKEN",
  "USER",
  "LOCAL_USERS",
  "USER_WEIGHT",
  "USER_HEIGHT",
  "USER_AGE",
  "USER_GENDER",
  "LOCAL_BMR",
  "LOCAL_TDEE",
  "USER_BODY_TYPE",
  "USER_TARGET_GOAL",
  "USER_BODY_FAT",
  "USER_FIXED_ACTIVITY",
  "USER_SPORTS_HABIT",
  "MEALS",
  "WATER_INTAKES",
  "NUTRITION_SYSTEM_STATE",
] as const;

export type VaultField = (typeof VAULT_FIELDS)[number];
export type VaultFields = Partial<Record<VaultField, string>>;
export type AnalysisField =
  | "USER_AGE"
  | "USER_GENDER"
  | "USER_HEIGHT"
  | "USER_WEIGHT"
  | "USER_TARGET_GOAL";

export interface LegacyVaultStorage {
  getItem: (field: VaultField) => string | undefined;
  removeItem: (field: VaultField) => void;
}

export interface AnalysisPayload {
  age?: number;
  gender?: string;
  heightCm?: number;
  weightKg?: number;
  goal?: string;
}

import type { User } from "@/src/query/hooks/useMe";

export type UserDraft = {
  firstName: string;
  lastName: string;
  email: string;
  age: string;
  weight: string;
  height: string;
  gender: string;
};

export type ValidationError = {
  title: string;
  message: string;
};

export type NormalizedUserUpdatePayload = {
  firstName: string;
  lastName: string;
  email: string;
  age: number;
  weight: number;
  height: number;
  gender: string;
};

const isValidEmail = (value: string): boolean => {
  const at = value.indexOf("@");
  const dot = value.lastIndexOf(".");
  return at > 0 && dot > at + 1 && dot < value.length - 1 && !/\s/.test(value);
};

const AGE_RANGE = { min: 1, max: 120 } as const;
const WEIGHT_RANGE = { min: 20, max: 500 } as const;
const HEIGHT_RANGE = { min: 50, max: 300 } as const;

const formatNumericField = (value: number | null | undefined): string =>
  typeof value === "number" && Number.isFinite(value) ? String(value) : "";

export const normalizeEmail = (value: string): string =>
  value.trim().toLocaleLowerCase();

export const parseNumericInput = (value: string): number => {
  const trimmed = value.trim();
  if (trimmed === "") {
    return Number.NaN;
  }
  return Number(trimmed);
};

export const createDraft = (user: User): UserDraft => ({
  firstName: user.firstName ?? "",
  lastName: user.lastName ?? "",
  email: user.email ?? "",
  age: formatNumericField(user.age),
  weight: formatNumericField(user.weight),
  height: formatNumericField(user.height),
  gender: user.gender ?? "other",
});

export const getUserProfileSyncKey = (user: User): string =>
  [
    user.email,
    user.firstName,
    user.lastName,
    formatNumericField(user.age),
    formatNumericField(user.weight),
    formatNumericField(user.height),
    user.gender,
  ].join("|");

const makeError = (
  t: (key: string) => string,
  messageKey: string,
): ValidationError => ({
  title: t("updateUser.ERROR_TITLE"),
  message: t(messageKey),
});

const hasValidName = (draft: UserDraft): boolean =>
  Boolean(draft.firstName.trim()) && Boolean(draft.lastName.trim());

const hasValidEmail = (draft: UserDraft, isGuest: boolean): boolean => {
  if (isGuest) {
    return true;
  }
  return isValidEmail(normalizeEmail(draft.email));
};

const isInRange = (value: number, min: number, max: number): boolean =>
  Number.isFinite(value) && value >= min && value <= max;

export const validateUserDraft = (
  draft: UserDraft,
  isGuest: boolean,
  _me: User,
  t: (key: string) => string,
): ValidationError | null => {
  if (!hasValidName(draft)) {
    return makeError(t, "updateUser.ERROR_NAME");
  }

  if (!hasValidEmail(draft, isGuest)) {
    return makeError(t, "updateUser.ERROR_EMAIL");
  }

  const age = parseNumericInput(draft.age);
  if (!Number.isInteger(age) || !isInRange(age, AGE_RANGE.min, AGE_RANGE.max)) {
    return makeError(t, "updateUser.ERROR_AGE");
  }

  const weight = parseNumericInput(draft.weight);
  if (!isInRange(weight, WEIGHT_RANGE.min, WEIGHT_RANGE.max)) {
    return makeError(t, "updateUser.ERROR_WEIGHT");
  }

  const height = parseNumericInput(draft.height);
  if (!isInRange(height, HEIGHT_RANGE.min, HEIGHT_RANGE.max)) {
    return makeError(t, "updateUser.ERROR_HEIGHT");
  }

  return null;
};

export const buildUserUpdatePayload = (
  draft: UserDraft,
  isGuest: boolean,
  me: User,
): NormalizedUserUpdatePayload => ({
  firstName: draft.firstName.trim(),
  lastName: draft.lastName.trim(),
  email: isGuest ? me.email : normalizeEmail(draft.email),
  age: parseNumericInput(draft.age),
  weight: parseNumericInput(draft.weight),
  height: parseNumericInput(draft.height),
  gender: draft.gender,
});

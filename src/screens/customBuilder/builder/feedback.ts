import type { TFunction } from "i18next";

export const builderOutcomeError = (t: TFunction, error: string): string =>
  t(`favorites.builder.errors.${error}`, { defaultValue: error });

export const builderExceptionError = (
  t: TFunction,
  error: unknown,
  fallbackKey: string,
): string =>
  error instanceof Error ? error.message : t(fallbackKey);

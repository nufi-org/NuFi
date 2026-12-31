import type { TFunction } from "i18next";
import { getDataLayoutStatus } from "@/src/screens/dataManagement/status";
import { readFavorites } from "@/src/utils/favorites";

export function resolveFavoritesBadge(
  component: string | undefined,
  t: TFunction,
): string | undefined {
  if (component !== "profile.favorites") return undefined;
  try {
    const count = readFavorites().items.length;
    if (count <= 0) return undefined;
    return t("favorites.profile.badge", { count });
  } catch {
    return undefined;
  }
}

function buildDataLayoutBadgeParts(
  status: ReturnType<typeof getDataLayoutStatus>,
  t: TFunction,
): string[] {
  const parts: string[] = [];
  if (status.customLayoutScreens > 0) {
    parts.push(
      t("dataLayout.profile.badge", {
        layouts: status.customLayoutScreens,
        vault: status.vaultEntries,
      }),
    );
  } else if (status.vaultEntries > 0) {
    parts.push(
      t("dataLayout.profile.badge", {
        layouts: 0,
        vault: status.vaultEntries,
      }),
    );
  }
  if (status.hasLocalCache) {
    parts.push(t("dataLayout.profile.badgeLocalCache"));
  }
  return parts;
}

export function resolveDataLayoutBadge(
  component: string | undefined,
  t: TFunction,
): string | undefined {
  if (component !== "profile.dataLayout") return undefined;
  try {
    const status = getDataLayoutStatus();
    if (!status.hasAnyRecoverableOrCustom) return undefined;
    const parts = buildDataLayoutBadgeParts(status, t);
    if (parts.length === 0) return undefined;
    return parts.join(" · ");
  } catch {
    return undefined;
  }
}

export function resolveModesBadge(
  component: string | undefined,
  t: TFunction,
  isCustomized: boolean,
): string | undefined {
  if (component !== "profile.modes" || !isCustomized) return undefined;
  return t("modes.customizedBadge");
}

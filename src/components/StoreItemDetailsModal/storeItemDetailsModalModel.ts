import Ionicons from "@expo/vector-icons/Ionicons";
import type { TFunction } from "i18next";
import { formatStoreItemSize } from "@/src/utils/storeItemMetadata";

const VALID_IONICON_NAMES = new Set(Object.keys(Ionicons.glyphMap ?? {}));

export const resolveSafeIconName = (
  candidate: string | undefined,
): keyof typeof Ionicons.glyphMap => {
  if (candidate && VALID_IONICON_NAMES.has(candidate)) {
    return candidate as keyof typeof Ionicons.glyphMap;
  }
  return "cube-outline";
};

export const resolveSizeLabel = (
  t: TFunction,
  sizeBytes: number | undefined,
): string => {
  const formattedSize = formatStoreItemSize(sizeBytes);
  if (formattedSize.unit === "mb") {
    return t("addonsStore.size_mb_value", { size: formattedSize.value });
  }
  if (formattedSize.unit === "kb") {
    return t("addonsStore.size_kb_value", { size: formattedSize.value });
  }
  return t("addonsStore.size_unknown");
};

export const resolveConnectionLabel = ({
  t,
  requiresNetwork,
  networkAvailable,
  networkMessage,
}: {
  t: TFunction;
  requiresNetwork: boolean;
  networkAvailable: boolean;
  networkMessage?: string;
}): string => {
  if (!requiresNetwork) return t("addonsStore.connection_offline_a11y");
  if (networkAvailable) return t("addonsStore.connection_online_a11y");
  return networkMessage ?? t("addonsStore.connection_online_a11y");
};

export type StoreDetailRow = {
  label: string;
  value: string;
  accent?: string;
};

export const buildStoreItemDetailRows = ({
  t,
  categoryLabel,
  itemTypeLabel,
  accentColor,
  sizeLabel,
  connectionLabel,
  requiresNetwork,
  version,
  installed,
  installedVersion,
}: {
  t: TFunction;
  categoryLabel: string;
  itemTypeLabel: string;
  accentColor: string;
  sizeLabel: string;
  connectionLabel: string;
  requiresNetwork: boolean;
  version?: string;
  installed: boolean;
  installedVersion?: string;
}): StoreDetailRow[] => {
  const rows: StoreDetailRow[] = [
    { label: t("addonsStore.detail_category"), value: categoryLabel },
    {
      label: t("addonsStore.detail_type"),
      value: itemTypeLabel,
      accent: accentColor,
    },
    { label: t("addonsStore.detail_size"), value: sizeLabel },
    {
      label: t("addonsStore.detail_connection"),
      value: connectionLabel,
      accent: requiresNetwork ? "#FCD34D" : "#86EFAC",
    },
  ];
  if (version && version !== "unknown") {
    rows.push({ label: t("addonsStore.detail_version"), value: version });
  }
  if (installed) {
    const label = t("addonsStore.installed");
    let value = label;
    if (installedVersion) {
      value = `${t("addonsStore.installed_version")}: ${installedVersion}`;
    }
    rows.push({ label, value, accent: "#86EFAC" });
  }
  return rows;
};

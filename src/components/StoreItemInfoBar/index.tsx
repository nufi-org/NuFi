import React, { useState } from "react";
import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import { formatStoreItemSize } from "@/src/utils/storeItemMetadata";
import { storeItemInfoBarStyles as styles } from "./StoreItemInfoBar.styles";
import {
  StoreItemConnectionTag,
  StoreItemSizeTag,
  StoreItemThumbnail,
  StoreItemTypeTag,
  type StoreItemImageState,
} from "./StoreItemInfoBarParts";

export interface StoreItemInfoBarProps {
  name: string;
  imageUrl?: string;
  fallbackIconName?: keyof typeof Ionicons.glyphMap | string;
  accentColor: string;
  itemTypeLabel: string;
  sizeBytes?: number;
  requiresNetwork: boolean;
}

interface ImageStatusEntry {
  uri: string;
  status: "loading" | "loaded" | "error";
}

const VALID_IONICON_NAMES = new Set(Object.keys(Ionicons.glyphMap ?? {}));

const resolveSafeIconName = (
  candidate: string | undefined,
): keyof typeof Ionicons.glyphMap => {
  if (candidate && VALID_IONICON_NAMES.has(candidate)) {
    return candidate as keyof typeof Ionicons.glyphMap;
  }
  return "cube-outline";
};

const resolveImageState = (
  imageUrl: string | undefined,
  entry: ImageStatusEntry | null,
): StoreItemImageState => {
  if (!imageUrl) return "idle";
  if (!entry) return "loading";
  if (entry.uri !== imageUrl) return "loading";
  return entry.status;
};

const resolveLoadEndState = (
  previous: ImageStatusEntry | null,
  uri: string,
): ImageStatusEntry => {
  if (!previous) return { uri, status: "loaded" };
  if (previous.uri !== uri) return { uri, status: "loaded" };
  if (previous.status === "error") return previous;
  return { uri, status: "loaded" };
};

const useStoreItemImageState = (imageUrl?: string) => {
  const [entry, setEntry] = useState<ImageStatusEntry | null>(null);
  const imageState = resolveImageState(imageUrl, entry);
  const markStatus = (status: "loading" | "loaded" | "error") => {
    if (!imageUrl) return;
    setEntry({ uri: imageUrl, status });
  };
  const handleLoadStart = () => markStatus("loading");
  const handleLoad = () => markStatus("loaded");
  const handleError = () => markStatus("error");
  const handleLoadEnd = () => {
    if (!imageUrl) return;
    setEntry((previous) => resolveLoadEndState(previous, imageUrl));
  };
  return {
    imageState,
    onLoadStart: handleLoadStart,
    onLoad: handleLoad,
    onError: handleError,
    onLoadEnd: handleLoadEnd,
  };
};

const resolveStoreItemLabels = ({
  t,
  sizeBytes,
  requiresNetwork,
}: {
  t: TFunction;
  sizeBytes?: number;
  requiresNetwork: boolean;
}) => {
  const formattedSize = formatStoreItemSize(sizeBytes);
  let sizeLabel = t("addonsStore.size_unknown");
  let sizeA11yLabel = t("addonsStore.size_unknown_a11y");
  if (formattedSize.unit === "mb") {
    sizeLabel = t("addonsStore.size_mb_value", { size: formattedSize.value });
    sizeA11yLabel = t("addonsStore.size_mb_a11y", { size: formattedSize.value });
  } else if (formattedSize.unit === "kb") {
    sizeLabel = t("addonsStore.size_kb_value", { size: formattedSize.value });
    sizeA11yLabel = t("addonsStore.size_kb_a11y", { size: formattedSize.value });
  }
  let connectionLabel = t("addonsStore.connection_offline_compact");
  let connectionA11yLabel = t("addonsStore.connection_offline_a11y");
  if (requiresNetwork) {
    connectionLabel = t("addonsStore.connection_online_compact");
    connectionA11yLabel = t("addonsStore.connection_online_a11y");
  }
  return { sizeLabel, sizeA11yLabel, connectionLabel, connectionA11yLabel };
};

export default function StoreItemInfoBar({
  name,
  imageUrl,
  fallbackIconName,
  accentColor,
  itemTypeLabel,
  sizeBytes,
  requiresNetwork,
}: StoreItemInfoBarProps) {
  const { t, i18n } = useTranslation();
  const { scale, responsiveSize } = useProportionalScale();
  const isRTL = i18n.dir() === "rtl";
  const image = useStoreItemImageState(imageUrl);
  const labels = resolveStoreItemLabels({ t, sizeBytes, requiresNetwork });
  const thumbSize = responsiveSize(28, { min: 26, max: 36 });
  const iconSize = responsiveSize(16, { min: 15, max: 20 });
  const nameFontSize = responsiveSize(12.5, { min: 11.5, max: 15 });
  const metaFontSize = responsiveSize(9.5, { min: 9, max: 11.5 });
  const barGap = scale(5, { min: 4, max: 9 });
  const barPaddingX = scale(7, { min: 6, max: 12 });
  const barPaddingY = responsiveSize(6, { min: 5, max: 9 });
  const safeIconName = resolveSafeIconName(fallbackIconName);
  const textAlign = isRTL ? "right" : "left";

  return (
    <View
      testID="store-item-info-bar"
      style={[
        styles.bar,
        {
          flexDirection: "row",
          direction: isRTL ? "rtl" : "ltr",
          gap: barGap,
          paddingHorizontal: barPaddingX,
          paddingVertical: barPaddingY,
        },
      ]}
    >
      <StoreItemThumbnail
        imageUrl={imageUrl}
        imageState={image.imageState}
        accentColor={accentColor}
        safeIconName={safeIconName}
        thumbSize={thumbSize}
        iconSize={iconSize}
        name={name}
        onLoadStart={image.onLoadStart}
        onLoadEnd={image.onLoadEnd}
        onLoad={image.onLoad}
        onError={image.onError}
      />
      <Text
        testID="store-item-name"
        numberOfLines={1}
        ellipsizeMode="tail"
        style={[styles.nameText, { fontSize: nameFontSize, textAlign }]}
      >
        {name}
      </Text>
      <StoreItemTypeTag
        itemTypeLabel={itemTypeLabel}
        accentColor={accentColor}
        metaFontSize={metaFontSize}
      />
      <StoreItemSizeTag
        sizeLabel={labels.sizeLabel}
        sizeA11yLabel={labels.sizeA11yLabel}
        metaFontSize={metaFontSize}
      />
      <StoreItemConnectionTag
        requiresNetwork={requiresNetwork}
        connectionLabel={labels.connectionLabel}
        connectionA11yLabel={labels.connectionA11yLabel}
        metaFontSize={metaFontSize}
        isRTL={isRTL}
      />
    </View>
  );
}

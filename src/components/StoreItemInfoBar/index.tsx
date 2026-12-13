import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import { formatStoreItemSize } from "@/src/utils/storeItemMetadata";

export interface StoreItemInfoBarProps {
  name: string;
  imageUrl?: string;
  fallbackIconName?: keyof typeof Ionicons.glyphMap | string;
  accentColor: string;
  itemTypeLabel: string;
  sizeBytes?: number;
  requiresNetwork: boolean;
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

  const [imageStatusByUri, setImageStatusByUri] = useState<{
    uri: string;
    status: "loading" | "loaded" | "error";
  } | null>(null);

  const imageState: "idle" | "loading" | "loaded" | "error" = !imageUrl
    ? "idle"
    : imageStatusByUri?.uri === imageUrl
      ? imageStatusByUri.status
      : "loading";

  const formattedSize = formatStoreItemSize(sizeBytes);
  const sizeLabel =
    formattedSize.unit === "mb"
      ? t("addonsStore.size_mb_value", { size: formattedSize.value })
      : formattedSize.unit === "kb"
        ? t("addonsStore.size_kb_value", { size: formattedSize.value })
        : t("addonsStore.size_unknown");

  const sizeA11yLabel =
    formattedSize.unit === "mb"
      ? t("addonsStore.size_mb_a11y", { size: formattedSize.value })
      : formattedSize.unit === "kb"
        ? t("addonsStore.size_kb_a11y", { size: formattedSize.value })
        : t("addonsStore.size_unknown_a11y");

  const connectionLabel = requiresNetwork
    ? t("addonsStore.connection_online_compact")
    : t("addonsStore.connection_offline_compact");

  const connectionA11yLabel = requiresNetwork
    ? t("addonsStore.connection_online_a11y")
    : t("addonsStore.connection_offline_a11y");

  const thumbSize = responsiveSize(28, { min: 26, max: 36 });
  const iconSize = responsiveSize(16, { min: 15, max: 20 });
  const nameFontSize = responsiveSize(12.5, { min: 11.5, max: 15 });
  const metaFontSize = responsiveSize(9.5, { min: 9, max: 11.5 });
  const barGap = scale(5, { min: 4, max: 9 });
  const barPaddingX = scale(7, { min: 6, max: 12 });
  const barPaddingY = responsiveSize(6, { min: 5, max: 9 });

  const safeIconName = resolveSafeIconName(fallbackIconName);
  const showLiveImage = Boolean(imageUrl) && imageState !== "error";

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
      <View
        style={[
          styles.imageSlot,
          {
            width: thumbSize,
            height: thumbSize,
            borderColor: `${accentColor}44`,
          },
        ]}
        accessible
        accessibilityLabel={t("addonsStore.item_image_a11y", { name })}
      >
        {showLiveImage && imageUrl ? (
          <>
            <Image
              testID="store-item-image"
              source={{ uri: imageUrl }}
              style={styles.image}
              resizeMode="cover"
              onLoadStart={() =>
                setImageStatusByUri({ uri: imageUrl, status: "loading" })
              }
              onLoadEnd={() =>
                setImageStatusByUri((prev) =>
                  prev?.uri === imageUrl && prev.status === "error"
                    ? prev
                    : { uri: imageUrl, status: "loaded" },
                )
              }
              onLoad={() =>
                setImageStatusByUri({ uri: imageUrl, status: "loaded" })
              }
              onError={() =>
                setImageStatusByUri({ uri: imageUrl, status: "error" })
              }
            />
            {imageState === "loading" ? (
              <View
                testID="store-item-image-loading"
                style={styles.loadingOverlay}
              >
                <ActivityIndicator size="small" color={accentColor} />
              </View>
            ) : null}
          </>
        ) : (
          <View
            testID="store-item-image-fallback"
            style={styles.fallbackIconWrap}
          >
            <Ionicons name={safeIconName} size={iconSize} color={accentColor} />
          </View>
        )}
      </View>

      <Text
        testID="store-item-name"
        numberOfLines={1}
        ellipsizeMode="tail"
        style={[
          styles.nameText,
          {
            fontSize: nameFontSize,
            textAlign: isRTL ? "right" : "left",
          },
        ]}
      >
        {name}
      </Text>

      <View
        testID="store-item-type"
        style={[
          styles.metaTag,
          {
            borderColor: `${accentColor}40`,
            backgroundColor: `${accentColor}16`,
          },
        ]}
      >
        <Text
          numberOfLines={1}
          style={[styles.typeText, { color: accentColor, fontSize: metaFontSize }]}
        >
          {itemTypeLabel}
        </Text>
      </View>

      <View
        testID="store-item-size"
        accessible
        accessibilityLabel={sizeA11yLabel}
        style={styles.metaTagNeutral}
      >
        <Text
          numberOfLines={1}
          style={[styles.sizeText, { fontSize: metaFontSize }]}
        >
          {sizeLabel}
        </Text>
      </View>

      <View
        testID="store-item-connection"
        accessible
        accessibilityLabel={connectionA11yLabel}
        style={[
          styles.connectionTag,
          {
            flexDirection: "row",
            direction: isRTL ? "rtl" : "ltr",
            borderColor: requiresNetwork
              ? "rgba(245, 158, 11, 0.35)"
              : "rgba(34, 197, 94, 0.35)",
            backgroundColor: requiresNetwork
              ? "rgba(245, 158, 11, 0.12)"
              : "rgba(34, 197, 94, 0.12)",
          },
        ]}
      >
        <View
          style={[
            styles.connectionDot,
            { backgroundColor: requiresNetwork ? "#F59E0B" : "#22C55E" },
          ]}
        />
        <Text
          numberOfLines={1}
          style={[
            styles.connectionText,
            {
              color: requiresNetwork ? "#FCD34D" : "#86EFAC",
              fontSize: metaFontSize,
            },
          ]}
        >
          {connectionLabel}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    width: "100%",
    alignItems: "center",
    flexWrap: "wrap",
    backgroundColor: "#141417",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#27272A",
    marginBottom: 10,
  },
  imageSlot: {
    borderRadius: 7,
    borderWidth: 1,
    backgroundColor: "#1E1E24",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  image: {
    width: "100%",
    height: "100%",
  },
  loadingOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(20, 20, 23, 0.65)",
  },
  fallbackIconWrap: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  nameText: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 56,
    color: "#F4F4F5",
    fontWeight: "700",
  },
  metaTag: {
    paddingHorizontal: 5,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    flexShrink: 0,
  },
  typeText: {
    fontWeight: "600",
  },
  metaTagNeutral: {
    paddingHorizontal: 5,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#2E2E35",
    backgroundColor: "#1C1C22",
    flexShrink: 0,
  },
  sizeText: {
    color: "#E4E4E7",
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  connectionTag: {
    alignItems: "center",
    gap: 3.5,
    paddingHorizontal: 5,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    flexShrink: 0,
  },
  connectionDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    flexShrink: 0,
  },
  connectionText: {
    fontWeight: "600",
  },
});

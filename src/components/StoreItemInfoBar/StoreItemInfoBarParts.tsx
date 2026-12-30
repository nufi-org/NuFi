import React from "react";
import {
  ActivityIndicator,
  Image,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { storeItemInfoBarStyles as styles } from "./StoreItemInfoBar.styles";

export type StoreItemImageState = "idle" | "loading" | "loaded" | "error";

interface StoreItemThumbnailProps {
  imageUrl?: string;
  imageState: StoreItemImageState;
  accentColor: string;
  safeIconName: keyof typeof Ionicons.glyphMap;
  thumbSize: number;
  iconSize: number;
  name: string;
  onLoadStart: () => void;
  onLoadEnd: () => void;
  onLoad: () => void;
  onError: () => void;
}

export const StoreItemThumbnail = ({
  imageUrl,
  imageState,
  accentColor,
  safeIconName,
  thumbSize,
  iconSize,
  name,
  onLoadStart,
  onLoadEnd,
  onLoad,
  onError,
}: StoreItemThumbnailProps) => {
  const { t } = useTranslation();
  let liveUri: string | undefined;
  if (imageUrl) {
    if (imageState !== "error") liveUri = imageUrl;
  }

  const imageSlotStyle = [
    styles.imageSlot,
    {
      width: thumbSize,
      height: thumbSize,
      borderColor: `${accentColor}44`,
    },
  ];

  return (
    <View
      style={imageSlotStyle}
      accessible
      accessibilityLabel={t("addonsStore.item_image_a11y", { name })}
    >
      {liveUri ? (
        <>
          <Image
            testID="store-item-image"
            source={{ uri: liveUri }}
            style={styles.image}
            resizeMode="cover"
            onLoadStart={onLoadStart}
            onLoadEnd={onLoadEnd}
            onLoad={onLoad}
            onError={onError}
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
  );
};

export const StoreItemTypeTag = ({
  itemTypeLabel,
  accentColor,
  metaFontSize,
}: {
  itemTypeLabel: string;
  accentColor: string;
  metaFontSize: number;
}) => (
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
);

export const StoreItemSizeTag = ({
  sizeLabel,
  sizeA11yLabel,
  metaFontSize,
}: {
  sizeLabel: string;
  sizeA11yLabel: string;
  metaFontSize: number;
}) => (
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
);

export const StoreItemConnectionTag = ({
  requiresNetwork,
  connectionLabel,
  connectionA11yLabel,
  metaFontSize,
  isRTL,
}: {
  requiresNetwork: boolean;
  connectionLabel: string;
  connectionA11yLabel: string;
  metaFontSize: number;
  isRTL: boolean;
}) => {
  let borderColor = "rgba(34, 197, 94, 0.35)";
  let backgroundColor = "rgba(34, 197, 94, 0.12)";
  let dotColor = "#22C55E";
  let textColor = "#86EFAC";
  if (requiresNetwork) {
    borderColor = "rgba(245, 158, 11, 0.35)";
    backgroundColor = "rgba(245, 158, 11, 0.12)";
    dotColor = "#F59E0B";
    textColor = "#FCD34D";
  }
  return (
    <View
      testID="store-item-connection"
      accessible
      accessibilityLabel={connectionA11yLabel}
      style={[
        styles.connectionTag,
        {
          flexDirection: "row",
          direction: isRTL ? "rtl" : "ltr",
          borderColor,
          backgroundColor,
        },
      ]}
    >
      <View style={[styles.connectionDot, { backgroundColor: dotColor }]} />
      <Text
        numberOfLines={1}
        style={[styles.connectionText, { color: textColor, fontSize: metaFontSize }]}
      >
        {connectionLabel}
      </Text>
    </View>
  );
};

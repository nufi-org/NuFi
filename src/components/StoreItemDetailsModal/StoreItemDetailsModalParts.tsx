import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { TFunction } from "i18next";
import type { StoreDetailRow } from "./storeItemDetailsModalModel";
import { resolveSafeIconName } from "./storeItemDetailsModalModel";
import { storeItemDetailsStyles as styles } from "./StoreItemDetailsModal.styles";
import { useModeTokens } from "@/src/modes/useModeTokens";

type ImageStatus = "loading" | "loaded" | "error";
type ImageStatusState = { uri: string; status: ImageStatus } | null;

const resolveImageState = (
  imageUrl: string | undefined,
  state: ImageStatusState,
): "idle" | ImageStatus => {
  if (!imageUrl) return "idle";
  if (state?.uri !== imageUrl) return "loading";
  return state.status;
};

const resolveShowLiveImage = (
  imageUrl: string | undefined,
  imageState: "idle" | ImageStatus,
): boolean => {
  if (!imageUrl) return false;
  return imageState !== "error";
};

const resolveLoadEndState = (
  prev: ImageStatusState,
  uri: string,
): { uri: string; status: ImageStatus } => {
  if (prev?.uri === uri) {
    if (prev.status === "error") return prev;
  }
  return { uri, status: "loaded" };
};

const StoreDetailsImage = ({
  imageUrl,
  accentColor,
  isLoading,
  onLoadStart,
  onLoadEnd,
  onLoad,
  onError,
}: {
  imageUrl: string;
  accentColor: string;
  isLoading: boolean;
  onLoadStart: () => void;
  onLoadEnd: () => void;
  onLoad: () => void;
  onError: () => void;
}) => (
  <>
    <Image
      testID="store-details-modal-image"
      source={{ uri: imageUrl }}
      style={styles.image}
      resizeMode="cover"
      onLoadStart={onLoadStart}
      onLoadEnd={onLoadEnd}
      onLoad={onLoad}
      onError={onError}
    />
    {isLoading ? (
      <View style={styles.loadingOverlay}>
        <ActivityIndicator size="small" color={accentColor} />
      </View>
    ) : null}
  </>
);

export const StoreDetailsImageSlot = ({
  imageUrl,
  fallbackIconName,
  accentColor,
  thumbSize,
  iconSize,
}: {
  imageUrl?: string;
  fallbackIconName?: string;
  accentColor: string;
  thumbSize: number;
  iconSize: number;
}) => {
  const safeIconName = resolveSafeIconName(fallbackIconName);
  const [statusByUri, setStatusByUri] = useState<ImageStatusState>(null);
  const imageState = resolveImageState(imageUrl, statusByUri);
  const showLiveImage = resolveShowLiveImage(imageUrl, imageState);
  const markStatus = (status: ImageStatus) => {
    if (imageUrl) setStatusByUri({ uri: imageUrl, status });
  };
  const handleLoadEnd = () => {
    if (!imageUrl) return;
    setStatusByUri((prev) => resolveLoadEndState(prev, imageUrl));
  };

  return (
    <View
      style={[
        styles.imageSlot,
        { width: thumbSize, height: thumbSize, borderColor: `${accentColor}44` },
      ]}
    >
      {showLiveImage && imageUrl ? (
        <StoreDetailsImage
          imageUrl={imageUrl}
          accentColor={accentColor}
          isLoading={imageState === "loading"}
          onLoadStart={() => markStatus("loading")}
          onLoadEnd={handleLoadEnd}
          onLoad={() => markStatus("loaded")}
          onError={() => markStatus("error")}
        />
      ) : (
        <View testID="store-details-modal-image-fallback">
          <Ionicons name={safeIconName} size={iconSize} color={accentColor} />
        </View>
      )}
    </View>
  );
};

export const StoreDetailsHeader = ({
  t,
  isRTL,
  onClose,
}: {
  t: TFunction;
  isRTL: boolean;
  onClose: () => void;
}) => {
  const tokens = useModeTokens();
  const closeSize = Math.max(44, tokens.surfaces.modal.closeSize);
  return (
  <View
    style={[
      styles.headerRow,
      { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
    ]}
  >
    <Text style={styles.modalTitle}>{t("addonsStore.details_modal_title")}</Text>
    <TouchableOpacity
      testID="store-details-modal-close-icon"
      accessibilityRole="button"
      accessibilityLabel={t("addonsStore.close_details")}
      onPress={onClose}
      style={[styles.closeIconBtn, { minWidth: closeSize, minHeight: closeSize }]}
      hitSlop={8}
    >
      <Ionicons name="close" size={18} color="#A1A1AA" />
    </TouchableOpacity>
  </View>
  );
};

export const StoreDetailsRows = ({
  rows,
  isRTL,
}: {
  rows: StoreDetailRow[];
  isRTL: boolean;
}) => (
  <View style={styles.rowsContainer}>
    {rows.map((row, index) => (
      <View
        key={row.label}
        style={[
          styles.detailRow,
          index === rows.length - 1 ? styles.detailRowLast : undefined,
          { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
        ]}
      >
        <Text style={styles.detailLabel}>{row.label}</Text>
        <Text
          style={[
            styles.detailValue,
            {
              textAlign: isRTL ? "left" : "right",
              ...(row.accent ? { color: row.accent } : {}),
            },
          ]}
        >
          {row.value}
        </Text>
      </View>
    ))}
  </View>
);

export const StoreDetailsHeroRow = ({
  name,
  description,
  imageUrl,
  fallbackIconName,
  accentColor,
  thumbSize,
  iconSize,
  isRTL,
}: {
  name: string;
  description?: string;
  imageUrl?: string;
  fallbackIconName?: string;
  accentColor: string;
  thumbSize: number;
  iconSize: number;
  isRTL: boolean;
}) => (
  <View
    style={[
      styles.heroRow,
      { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
    ]}
  >
    <StoreDetailsImageSlot
      imageUrl={imageUrl}
      fallbackIconName={fallbackIconName}
      accentColor={accentColor}
      thumbSize={thumbSize}
      iconSize={iconSize}
    />
    <View style={styles.heroTextCol}>
      <Text
        testID="store-details-modal-name"
        style={[styles.itemName, { textAlign: isRTL ? "right" : "left" }]}
      >
        {name}
      </Text>
      {description ? (
        <Text
          testID="store-details-modal-description"
          style={[styles.descriptionText, { textAlign: isRTL ? "right" : "left" }]}
        >
          {description}
        </Text>
      ) : null}
    </View>
  </View>
);

export const StoreDetailsCloseButton = ({
  t,
  onClose,
}: {
  t: TFunction;
  onClose: () => void;
}) => {
  const tokens = useModeTokens();
  return (
    <TouchableOpacity
      testID="store-details-modal-close"
      accessibilityRole="button"
      accessibilityLabel={t("addonsStore.close_details")}
      onPress={onClose}
      style={[
        styles.closeBtn,
        {
          minHeight: Math.max(44, tokens.surfaces.modal.minTargetSize),
          justifyContent: "center",
        },
      ]}
    >
      <Text style={styles.closeBtnText}>{t("addonsStore.close_details")}</Text>
    </TouchableOpacity>
  );
};

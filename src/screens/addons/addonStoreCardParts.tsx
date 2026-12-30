import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useProportionalScale } from "../../utils/scaling";
import {
  getAddonMessage,
  type StoreAddon,
  type StoreLabels,
} from "./localizationAndRouting";
import { resolveSafeIconName, styles } from "./addonStoreCardStyles";

type ImageStatus = "loading" | "loaded" | "error";

interface ImageStatusEntry {
  uri: string;
  status: ImageStatus;
}

function resolveCardImageState(
  imageUrl: string | undefined,
  entry: ImageStatusEntry | null,
): "idle" | ImageStatus {
  if (!imageUrl) return "idle";
  if (entry?.uri !== imageUrl) return "loading";
  return entry.status;
}

function resolveLoadedImageStatus(
  previous: ImageStatusEntry | null,
  uri: string,
): ImageStatusEntry {
  if (previous?.uri === uri && previous.status === "error") return previous;
  return { uri, status: "loaded" };
}

function CardThumbnailImage(props: {
  imageUrl: string;
  imageState: "idle" | ImageStatus;
  accentColor: string;
  setImageStatusByUri: React.Dispatch<React.SetStateAction<ImageStatusEntry | null>>;
}) {
  const { imageUrl, imageState, accentColor, setImageStatusByUri } = props;
  return (
    <>
      <Image
        testID="store-item-image"
        source={{ uri: imageUrl }}
        style={styles.thumbImage}
        resizeMode="cover"
        onLoadStart={() =>
          setImageStatusByUri({ uri: imageUrl, status: "loading" })
        }
        onLoadEnd={() =>
          setImageStatusByUri((prev) => resolveLoadedImageStatus(prev, imageUrl))
        }
        onLoad={() =>
          setImageStatusByUri({ uri: imageUrl, status: "loaded" })
        }
        onError={() =>
          setImageStatusByUri({ uri: imageUrl, status: "error" })
        }
      />
      {imageState === "loading" ? (
        <View style={styles.thumbLoadingOverlay}>
          <ActivityIndicator size="small" color={accentColor} />
        </View>
      ) : null}
    </>
  );
}

const CardThumbnail = ({
  imageUrl,
  imageA11yLabel,
  thumbSize,
  iconSize,
  safeIconName,
  accentColor,
  isDark,
}: {
  imageUrl?: string;
  imageA11yLabel: string;
  thumbSize: number;
  iconSize: number;
  safeIconName: keyof typeof Ionicons.glyphMap;
  accentColor: string;
  isDark: boolean;
}) => {
  const [imageStatusByUri, setImageStatusByUri] =
    useState<ImageStatusEntry | null>(null);
  const imageState = resolveCardImageState(imageUrl, imageStatusByUri);
  const showImage = Boolean(imageUrl) && imageState !== "error";

  return (
    <View
      style={[
        styles.thumbSlot,
        {
          width: thumbSize,
          height: thumbSize,
          backgroundColor: isDark ? "#141418" : "#F8FAFC",
          borderColor: `${accentColor}44`,
        },
      ]}
      accessible
      accessibilityLabel={imageA11yLabel}
    >
      {showImage && imageUrl ? (
        <CardThumbnailImage
          imageUrl={imageUrl}
          imageState={imageState}
          accentColor={accentColor}
          setImageStatusByUri={setImageStatusByUri}
        />
      ) : (
        <View testID="store-item-image-fallback">
          <Ionicons name={safeIconName} size={iconSize} color={accentColor} />
        </View>
      )}
    </View>
  );
};

const DownloadOrProgressButton = ({
  testID,
  label,
  progress,
  progressText,
  padStyle,
  actionFontSize,
  onPress,
}: {
  testID: string;
  label: string;
  progress?: number;
  progressText: (val: number) => string;
  padStyle: { paddingHorizontal: number; paddingVertical: number };
  actionFontSize: number;
  onPress: () => void;
}) =>
  progress !== undefined ? (
    <Text style={styles.progressText}>{progressText(progress)}</Text>
  ) : (
    <TouchableOpacity
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.compactActionBtn, styles.downloadBtn, padStyle]}
      onPress={onPress}
    >
      <Text style={[styles.btnText, { fontSize: actionFontSize }]}>{label}</Text>
    </TouchableOpacity>
  );

export const CardActionButtons = ({
  item,
  installed,
  updateAvailable,
  progress,
  showQuickAdd,
  placedOnScreen,
  labels,
  actionPadX,
  actionPadY,
  actionFontSize,
  onDownload,
  onDelete,
  onQuickAdd,
}: {
  item: StoreAddon;
  installed: boolean;
  updateAvailable: boolean;
  progress?: number;
  showQuickAdd: boolean;
  placedOnScreen: boolean;
  labels: StoreLabels;
  actionPadX: number;
  actionPadY: number;
  actionFontSize: number;
  onDownload: (item: StoreAddon) => void;
  onDelete: (item: StoreAddon) => void;
  onQuickAdd: (item: StoreAddon) => void;
}) => {
  const padStyle = { paddingHorizontal: actionPadX, paddingVertical: actionPadY };
  if (!installed) {
    return (
      <DownloadOrProgressButton
        testID="store-item-download-btn"
        label={labels.download}
        progress={progress}
        progressText={labels.progress}
        padStyle={padStyle}
        actionFontSize={actionFontSize}
        onPress={() => onDownload(item)}
      />
    );
  }

  const quickAddLabel = placedOnScreen ? labels.addedToScreen : labels.quickAdd;
  return (
    <>
      {updateAvailable ? (
        <DownloadOrProgressButton
          testID="store-item-update-btn"
          label={labels.update}
          progress={progress}
          progressText={labels.progress}
          padStyle={padStyle}
          actionFontSize={actionFontSize}
          onPress={() => onDownload(item)}
        />
      ) : null}

      {showQuickAdd ? (
        <TouchableOpacity
          testID="store-item-quick-add-btn"
          accessibilityRole="button"
          accessibilityLabel={quickAddLabel}
          style={[styles.compactActionBtn, styles.quickAddBtn, padStyle]}
          onPress={() => onQuickAdd(item)}
        >
          <Text style={[styles.btnText, { fontSize: actionFontSize }]}>
            {quickAddLabel}
          </Text>
        </TouchableOpacity>
      ) : null}

      <TouchableOpacity
        testID="store-item-delete-btn"
        accessibilityRole="button"
        accessibilityLabel={labels.delete}
        style={[styles.compactActionBtn, styles.deleteBtn, padStyle]}
        onPress={() => onDelete(item)}
      >
        <Text style={[styles.btnText, { fontSize: actionFontSize }]}>
          {labels.delete}
        </Text>
      </TouchableOpacity>
    </>
  );
};

export const CardTitleGroup = ({
  item,
  title,
  imageUrl,
  fallbackIconName,
  accentColor,
  isDark,
  rowDir,
  textAlign,
  labels,
  onOpenDetails,
}: {
  item: StoreAddon;
  title: string;
  imageUrl?: string;
  fallbackIconName?: string;
  accentColor: string;
  isDark: boolean;
  rowDir: { flexDirection: "row"; direction: "rtl" | "ltr" };
  textAlign: "right" | "left";
  labels: StoreLabels;
  onOpenDetails: (item: StoreAddon) => void;
}) => {
  const { responsiveSize } = useProportionalScale();
  const infoCircleSize = responsiveSize(20, { min: 19, max: 24 });

  return (
    <View style={[styles.cardTitleGroup, rowDir]}>
      <CardThumbnail
        imageUrl={imageUrl}
        imageA11yLabel={labels.imageA11y(title)}
        thumbSize={responsiveSize(28, { min: 26, max: 34 })}
        iconSize={responsiveSize(15, { min: 14, max: 18 })}
        safeIconName={resolveSafeIconName(fallbackIconName)}
        accentColor={accentColor}
        isDark={isDark}
      />
      <Text
        testID="store-item-name"
        numberOfLines={1}
        ellipsizeMode="tail"
        style={[
          styles.cardTitle,
          {
            fontSize: responsiveSize(13.5, { min: 12.5, max: 16 }),
            color: isDark ? "#F4F4F5" : "#0F172A",
            textAlign,
          },
        ]}
      >
        {title}
      </Text>
      <TouchableOpacity
        testID="store-item-details-btn"
        accessibilityRole="button"
        accessibilityLabel={labels.detailsButtonA11y(title)}
        onPress={() => onOpenDetails(item)}
        hitSlop={6}
        style={[
          styles.detailsCircleBtn,
          {
            width: infoCircleSize,
            height: infoCircleSize,
            borderRadius: infoCircleSize / 2,
            backgroundColor: isDark ? "#27272A" : "#F1F5F9",
            borderColor: isDark ? "#3F3F46" : "#CBD5E1",
          },
        ]}
      >
        <Text
          style={[
            styles.detailsCircleText,
            { color: isDark ? "#E4E4E7" : "#334155" },
          ]}
        >
          {labels.infoMark}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

export function resolveNetworkMessage(
  item: StoreAddon,
  language: string,
  tAddon: (key: string) => string,
  fallback: string,
): string {
  return (
    getAddonMessage(item, "internetRequired", language) ||
    tAddon("internetRequired") ||
    fallback
  );
}

export function AddonStoreStatusMessages(props: {
  item: StoreAddon;
  installed: boolean;
  installedVersionLabel?: string;
  networkAvailable: boolean;
  networkMessage: string;
  labels: StoreLabels;
  textAlign: "right" | "left";
  rowDir: { flexDirection: "row"; direction: "rtl" | "ltr" };
}) {
  const {
    item,
    installed,
    installedVersionLabel,
    networkAvailable,
    networkMessage,
    labels,
    textAlign,
    rowDir,
  } = props;
  const showNetworkRequirement = item.requiresNetwork && !networkAvailable;
  return (
    <>
      {installed ? (
        <View style={[styles.statusRow, rowDir]}>
          <Text style={styles.installedText}>{labels.installed}</Text>
          {installedVersionLabel ? (
            <Text style={styles.installedVersionText}>
              {installedVersionLabel}
            </Text>
          ) : null}
        </View>
      ) : null}
      {showNetworkRequirement ? (
        <Text style={[styles.networkRequirement, { textAlign }]}>
          {networkMessage}
        </Text>
      ) : null}
      {!item.definitionAvailable ? (
        <Text style={[styles.offlineNotice, { textAlign }]}>
          {labels.offlineUnavailable}
        </Text>
      ) : null}
    </>
  );
}


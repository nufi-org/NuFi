import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useProportionalScale } from "../../utils/scaling";
import { useAddonTranslator } from "../../i18n/addonTranslations";
import {
  getAddonMessage,
  getLocalizedText,
  type StoreAddon,
  type StoreLabels,
} from "./localizationAndRouting";

const VALID_IONICON_NAMES = new Set(Object.keys(Ionicons.glyphMap ?? {}));

export const resolveSafeIconName = (
  candidate: string | undefined,
): keyof typeof Ionicons.glyphMap =>
  candidate && VALID_IONICON_NAMES.has(candidate)
    ? (candidate as keyof typeof Ionicons.glyphMap)
    : "cube-outline";

export interface AddonStoreCardProps {
  item: StoreAddon;
  installed: boolean;
  installedVersion?: string;
  updateAvailable: boolean;
  progress?: number;
  networkAvailable: boolean;
  isRTL: boolean;
  language: string;
  imageUrl?: string;
  fallbackIconName?: string;
  accentColor: string;
  showQuickAdd: boolean;
  placedOnScreen: boolean;
  labels: StoreLabels;
  isDark: boolean;
  onOpenDetails: (item: StoreAddon) => void;
  onDownload: (item: StoreAddon) => void;
  onDelete: (item: StoreAddon) => void;
  onQuickAdd: (item: StoreAddon) => void;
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
  const [imageStatusByUri, setImageStatusByUri] = useState<{
    uri: string;
    status: "loading" | "loaded" | "error";
  } | null>(null);

  const imageState: "idle" | "loading" | "loaded" | "error" = !imageUrl
    ? "idle"
    : imageStatusByUri?.uri === imageUrl
      ? imageStatusByUri.status
      : "loading";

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
      {imageUrl && imageState !== "error" ? (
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
            <View style={styles.thumbLoadingOverlay}>
              <ActivityIndicator size="small" color={accentColor} />
            </View>
          ) : null}
        </>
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

const CardActionButtons = ({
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

const CardTitleGroup = ({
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

export const AddonStoreCard = (props: AddonStoreCardProps) => {
  const { item, installed, installedVersion, isRTL, language, labels, isDark } =
    props;
  const { t: tAddon } = useAddonTranslator(item.id);
  const { scale, responsiveSize } = useProportionalScale();
  const addonText = getLocalizedText(item, language);
  const networkMessage =
    getAddonMessage(item, "internetRequired", language) ||
    tAddon("internetRequired") ||
    labels.requiresNetwork;
  const installedVersionLabel = installedVersion
    ? `${labels.installedVersion}: ${installedVersion}`
    : undefined;
  const rowDir = {
    flexDirection: "row" as const,
    direction: isRTL ? ("rtl" as const) : ("ltr" as const),
  };
  const textAlign = isRTL ? ("right" as const) : ("left" as const);

  return (
    <View
      testID={`store-addon-card-${item.id}`}
      style={[
        styles.card,
        {
          direction: isRTL ? "rtl" : "ltr",
          backgroundColor: isDark ? "#18181B" : "#FFFFFF",
          borderColor: isDark ? "#27272A" : "#E2E8F0",
        },
      ]}
    >
      <View style={[styles.cardHeaderRow, rowDir]}>
        <CardTitleGroup
          item={item}
          title={addonText.title}
          imageUrl={props.imageUrl}
          fallbackIconName={props.fallbackIconName}
          accentColor={props.accentColor}
          isDark={isDark}
          rowDir={rowDir}
          textAlign={textAlign}
          labels={labels}
          onOpenDetails={props.onOpenDetails}
        />

        <View style={[styles.cardActionsGroup, rowDir]}>
          <CardActionButtons
            item={item}
            installed={installed}
            updateAvailable={props.updateAvailable}
            progress={props.progress}
            showQuickAdd={props.showQuickAdd}
            placedOnScreen={props.placedOnScreen}
            labels={labels}
            actionPadX={scale(10, { min: 8, max: 12 })}
            actionPadY={responsiveSize(5, { min: 4, max: 6 })}
            actionFontSize={responsiveSize(11.5, { min: 10.5, max: 12.5 })}
            onDownload={props.onDownload}
            onDelete={props.onDelete}
            onQuickAdd={props.onQuickAdd}
          />
        </View>
      </View>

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

      {item.requiresNetwork && !props.networkAvailable ? (
        <Text style={[styles.networkRequirement, { textAlign }]}>
          {networkMessage}
        </Text>
      ) : null}
      {!item.definitionAvailable ? (
        <Text style={[styles.offlineNotice, { textAlign }]}>
          {labels.offlineUnavailable}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#1e1e1e",
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#27272A",
    marginBottom: 12,
    gap: 6,
  },
  cardHeaderRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardTitleGroup: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    gap: 7,
  },
  thumbSlot: {
    borderRadius: 7,
    borderWidth: 1,
    backgroundColor: "#141418",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  thumbImage: { width: "100%", height: "100%" },
  thumbLoadingOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(20, 20, 24, 0.65)",
  },
  cardTitle: { flexShrink: 1, minWidth: 0, fontWeight: "700", color: "#F4F4F5" },
  detailsCircleBtn: {
    backgroundColor: "#27272A",
    borderWidth: 1,
    borderColor: "#3F3F46",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  detailsCircleText: {
    color: "#E4E4E7",
    fontSize: 12,
    fontWeight: "800",
    lineHeight: 14,
    includeFontPadding: false,
  },
  cardActionsGroup: { alignItems: "center", gap: 6, flexShrink: 0 },
  compactActionBtn: {
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  statusRow: { alignItems: "center", gap: 8 },
  networkRequirement: { color: "#ff9800", fontSize: 11.5 },
  installedText: { color: "#059669", fontSize: 11.5, fontWeight: "600" },
  installedVersionText: { color: "#64748B", fontSize: 11.5 },
  offlineNotice: { color: "#D97706", fontSize: 11.5 },
  downloadBtn: { backgroundColor: "#059669" },
  deleteBtn: { backgroundColor: "#D97706" },
  quickAddBtn: { backgroundColor: "#0284C7" },
  btnText: { color: "#fff", fontWeight: "700" },
  progressText: {
    color: "#ff9800",
    textAlign: "center",
    fontWeight: "700",
    fontSize: 11.5,
  },
});

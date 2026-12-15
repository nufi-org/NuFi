import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import { formatStoreItemSize } from "@/src/utils/storeItemMetadata";

export interface StoreItemDetailsModalProps {
  visible: boolean;
  onClose: () => void;
  name: string;
  description?: string;
  imageUrl?: string;
  fallbackIconName?: string;
  accentColor: string;
  categoryLabel: string;
  itemTypeLabel: string;
  sizeBytes?: number;
  requiresNetwork: boolean;
  networkAvailable: boolean;
  networkMessage?: string;
  version?: string;
  installed: boolean;
  installedVersion?: string;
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

export default function StoreItemDetailsModal({
  visible,
  onClose,
  name,
  description,
  imageUrl,
  fallbackIconName,
  accentColor,
  categoryLabel,
  itemTypeLabel,
  sizeBytes,
  requiresNetwork,
  networkAvailable,
  networkMessage,
  version,
  installed,
  installedVersion,
}: StoreItemDetailsModalProps) {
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

  const connectionLabel = requiresNetwork
    ? networkAvailable
      ? t("addonsStore.connection_online_a11y")
      : (networkMessage ?? t("addonsStore.connection_online_a11y"))
    : t("addonsStore.connection_offline_a11y");

  const thumbSize = responsiveSize(48, { min: 42, max: 56 });
  const iconSize = responsiveSize(24, { min: 20, max: 28 });
  const modalPadding = scale(16, { min: 14, max: 20 });
  const showLiveImage = Boolean(imageUrl) && imageState !== "error";
  const safeIconName = resolveSafeIconName(fallbackIconName);

  const detailRows: { label: string; value: string; accent?: string }[] = [
    {
      label: t("addonsStore.detail_category"),
      value: categoryLabel,
    },
    {
      label: t("addonsStore.detail_type"),
      value: itemTypeLabel,
      accent: accentColor,
    },
    {
      label: t("addonsStore.detail_size"),
      value: sizeLabel,
    },
    {
      label: t("addonsStore.detail_connection"),
      value: connectionLabel,
      accent: requiresNetwork ? "#FCD34D" : "#86EFAC",
    },
    ...(version && version !== "unknown"
      ? [
          {
            label: t("addonsStore.detail_version"),
            value: version,
          },
        ]
      : []),
    ...(installed
      ? [
          {
            label: t("addonsStore.installed"),
            value: installedVersion
              ? `${t("addonsStore.installed_version")}: ${installedVersion}`
              : t("addonsStore.installed"),
            accent: "#86EFAC",
          },
        ]
      : []),
  ];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable
          testID="store-details-modal-backdrop"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View
          testID="store-details-modal"
          style={[
            styles.dialog,
            {
              direction: isRTL ? "rtl" : "ltr",
              padding: modalPadding,
            },
          ]}
        >
          <View
            style={[
              styles.headerRow,
              { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
            ]}
          >
            <Text style={styles.modalTitle}>
              {t("addonsStore.details_modal_title")}
            </Text>
            <TouchableOpacity
              testID="store-details-modal-close-icon"
              accessibilityRole="button"
              accessibilityLabel={t("addonsStore.close_details")}
              onPress={onClose}
              style={styles.closeIconBtn}
              hitSlop={8}
            >
              <Ionicons name="close" size={18} color="#A1A1AA" />
            </TouchableOpacity>
          </View>

          <ScrollView
            testID="store-details-modal-scroll"
            style={styles.bodyScroll}
            showsVerticalScrollIndicator
            nestedScrollEnabled
          >
            <View
              style={[
                styles.heroRow,
                { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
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
              >
                {showLiveImage && imageUrl ? (
                  <>
                    <Image
                      testID="store-details-modal-image"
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
                      <View style={styles.loadingOverlay}>
                        <ActivityIndicator size="small" color={accentColor} />
                      </View>
                    ) : null}
                  </>
                ) : (
                  <View testID="store-details-modal-image-fallback">
                    <Ionicons
                      name={safeIconName}
                      size={iconSize}
                      color={accentColor}
                    />
                  </View>
                )}
              </View>

              <View style={styles.heroTextCol}>
                <Text
                  testID="store-details-modal-name"
                  style={[
                    styles.itemName,
                    { textAlign: isRTL ? "right" : "left" },
                  ]}
                >
                  {name}
                </Text>
                {description ? (
                  <Text
                    testID="store-details-modal-description"
                    style={[
                      styles.descriptionText,
                      { textAlign: isRTL ? "right" : "left" },
                    ]}
                  >
                    {description}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.rowsContainer}>
              {detailRows.map((row, index) => (
                <View
                  key={row.label}
                  style={[
                    styles.detailRow,
                    index === detailRows.length - 1
                      ? styles.detailRowLast
                      : undefined,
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
          </ScrollView>

          <TouchableOpacity
            testID="store-details-modal-close"
            accessibilityRole="button"
            accessibilityLabel={t("addonsStore.close_details")}
            onPress={onClose}
            style={styles.closeBtn}
          >
            <Text style={styles.closeBtnText}>
              {t("addonsStore.close_details")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.72)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  dialog: {
    width: "100%",
    maxWidth: 400,
    maxHeight: "80%",
    overflow: "hidden",
    backgroundColor: "#18181B",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#27272A",
  },
  headerRow: {
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  modalTitle: {
    color: "#F4F4F5",
    fontSize: 15,
    fontWeight: "700",
  },
  closeIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#27272A",
    alignItems: "center",
    justifyContent: "center",
  },
  bodyScroll: {
    flexShrink: 1,
    marginBottom: 14,
  },
  heroRow: {
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 14,
  },
  imageSlot: {
    borderRadius: 10,
    borderWidth: 1,
    backgroundColor: "#202026",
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
    backgroundColor: "rgba(24, 24, 27, 0.65)",
  },
  heroTextCol: {
    flex: 1,
    minWidth: 0,
  },
  itemName: {
    color: "#F4F4F5",
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 4,
  },
  descriptionText: {
    color: "#A1A1AA",
    fontSize: 13,
    lineHeight: 18,
  },
  rowsContainer: {
    backgroundColor: "#121215",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#27272A",
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  detailRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#27272A",
  },
  detailRowLast: {
    borderBottomWidth: 0,
  },
  detailLabel: {
    color: "#A1A1AA",
    fontSize: 12.5,
    fontWeight: "600",
  },
  detailValue: {
    flex: 1,
    color: "#F4F4F5",
    fontSize: 12.5,
    fontWeight: "600",
  },
  closeBtn: {
    backgroundColor: "#27272A",
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: "center",
  },
  closeBtnText: {
    color: "#F4F4F5",
    fontSize: 13,
    fontWeight: "600",
  },
});

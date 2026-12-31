import React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useModalFocusContainment } from "@/src/modes/useModalFocusContainment";
import {
  StoreDetailsCloseButton,
  StoreDetailsHeader,
  StoreDetailsHeroRow,
  StoreDetailsRows,
} from "./StoreItemDetailsModalParts";
import { storeItemDetailsStyles as styles } from "./StoreItemDetailsModal.styles";
import {
  buildStoreItemDetailRows,
  resolveConnectionLabel,
  resolveSizeLabel,
} from "./storeItemDetailsModalModel";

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
  const tokens = useModeTokens();
  useModalFocusContainment(visible, "store-details-modal", onClose);
  const isRTL = i18n.dir() === "rtl";
  const thumbSize = responsiveSize(48, { min: 42, max: 56 });
  const iconSize = responsiveSize(24, { min: 20, max: 28 });
  const modalPadding = Math.max(
    scale(16, { min: 14, max: 20 }),
    tokens.surfaces.modal.padding,
  );
  const sizeLabel = resolveSizeLabel(t, sizeBytes);
  const connectionLabel = resolveConnectionLabel({
    t,
    requiresNetwork,
    networkAvailable,
    networkMessage,
  });
  const detailRows = buildStoreItemDetailRows({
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
  });

  return (
    <Modal
      visible={visible}
      transparent
      animationType={tokens.reducedMotion ? "none" : "fade"}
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
            { direction: isRTL ? "rtl" : tokens.direction, padding: modalPadding },
          ]}
        >
          <StoreDetailsHeader t={t} isRTL={isRTL} onClose={onClose} />
          <ScrollView
            testID="store-details-modal-scroll"
            style={styles.bodyScroll}
            showsVerticalScrollIndicator
            nestedScrollEnabled
          >
            <StoreDetailsHeroRow
              name={name}
              description={description}
              imageUrl={imageUrl}
              fallbackIconName={fallbackIconName}
              accentColor={accentColor}
              thumbSize={thumbSize}
              iconSize={iconSize}
              isRTL={isRTL}
            />
            <StoreDetailsRows rows={detailRows} isRTL={isRTL} />
          </ScrollView>
          <StoreDetailsCloseButton t={t} onClose={onClose} />
        </View>
      </View>
    </Modal>
  );
}

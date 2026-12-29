import React from "react";
import { View, useColorScheme } from "react-native";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import type {
  SignalStatus,
  StoreConnectionStatus,
} from "@/src/utils/storeStatusLogic";
import {
  StoreStatusConnectionLabel,
  StoreStatusSignalIndicator,
  StoreStatusTransfers,
} from "./StoreStatusBarParts";
import {
  resolveStoreStatusBarLabels,
  shouldHideStoreStatusBar,
} from "./storeStatusBarModel";
import { storeStatusBarStyles } from "./storeStatusBarStyles";

export interface StoreStatusBarProps {
  connectionStatus: StoreConnectionStatus;
  signal: SignalStatus;
  pendingRequestsCount: number;
  activeDownloadsCount: number;
  autoHideWhenIdle?: boolean;
}

export default function StoreStatusBar({
  connectionStatus,
  signal,
  pendingRequestsCount,
  activeDownloadsCount,
  autoHideWhenIdle = true,
}: StoreStatusBarProps) {
  const { t, i18n } = useTranslation();
  const colorScheme = useColorScheme();
  const isDark = colorScheme !== "light";
  const { scale, responsiveSize } = useProportionalScale();
  const isRTL = i18n.dir() === "rtl";

  if (
    shouldHideStoreStatusBar({
      autoHideWhenIdle,
      connectionStatus,
      pendingRequestsCount,
      activeDownloadsCount,
      signal,
    })
  ) {
    return null;
  }
  const labels = resolveStoreStatusBarLabels({
    connectionStatus,
    signalQuality: signal.quality,
    isDark,
    t,
  });
  const horizontalPadding = scale(12, { min: 10, max: 18 });
  const verticalPadding = responsiveSize(9, { min: 7, max: 12 });
  const wifiWidth = responsiveSize(22, { min: 20, max: 26 });
  const wifiHeight = responsiveSize(18, { min: 16, max: 22 });
  const arrowSize = responsiveSize(15, { min: 14, max: 18 });
  const fontSize = responsiveSize(12.5, { min: 11.5, max: 14 });
  const countFontSize = responsiveSize(12, { min: 11, max: 13.5 });

  return (
    <View
      testID="store-status-bar"
      style={[
        storeStatusBarStyles.bar,
        {
          flexDirection: "row",
          direction: isRTL ? "rtl" : "ltr",
          backgroundColor: isDark ? "#18181B" : "#F8FAFC",
          borderBottomColor: isDark ? "#27272A" : "#E2E8F0",
          paddingHorizontal: horizontalPadding,
          paddingVertical: verticalPadding,
        },
      ]}
    >
      <StoreStatusSignalIndicator
        signal={signal}
        label={labels.signalLabel}
        width={wifiWidth}
        height={wifiHeight}
      />
      <StoreStatusConnectionLabel
        statusText={labels.statusText}
        statusDotColor={labels.statusDotColor}
        statusTextColor={labels.statusTextColor}
        fontSize={fontSize}
      />
      <StoreStatusTransfers
        pendingRequestsCount={pendingRequestsCount}
        activeDownloadsCount={activeDownloadsCount}
        arrowSize={arrowSize}
        countFontSize={countFontSize}
        isRTL={isRTL}
      />
    </View>
  );
}

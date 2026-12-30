import React from "react";
import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import Svg, { Circle, Path } from "react-native-svg";
import { useTranslation } from "react-i18next";
import type { SignalStatus } from "@/src/utils/storeStatusLogic";
import { storeStatusBarStyles } from "./storeStatusBarStyles";

const INACTIVE_BAR_COLOR = "#3F3F46";
const OFFLINE_DOT_COLOR = "#991B1B";

const WifiSignalIcon = ({
  signal,
  width,
  height,
}: {
  signal: SignalStatus;
  width: number;
  height: number;
}) => {
  const dotColor = signal.bars === 0 ? OFFLINE_DOT_COLOR : signal.color;
  const bar1Color = signal.bars >= 1 ? signal.color : INACTIVE_BAR_COLOR;
  const bar2Color = signal.bars >= 2 ? signal.color : INACTIVE_BAR_COLOR;
  const bar3Color = signal.bars >= 3 ? signal.color : INACTIVE_BAR_COLOR;
  return (
    <Svg width={width} height={height} viewBox="0 0 24 20">
      <Path
        d="M 2.5 7.2 A 13.5 13.5 0 0 1 21.5 7.2"
        stroke={bar3Color}
        strokeWidth={2.3}
        strokeLinecap="round"
        fill="none"
      />
      <Path
        d="M 5.8 10.6 A 9 9 0 0 1 18.2 10.6"
        stroke={bar2Color}
        strokeWidth={2.3}
        strokeLinecap="round"
        fill="none"
      />
      <Path
        d="M 9.2 14 A 4.4 4.4 0 0 1 14.8 14"
        stroke={bar1Color}
        strokeWidth={2.3}
        strokeLinecap="round"
        fill="none"
      />
      <Circle cx={12} cy={17.2} r={1.7} fill={dotColor} />
    </Svg>
  );
};

export const StoreStatusSignalIndicator = ({
  signal,
  label,
  width,
  height,
}: {
  signal: SignalStatus;
  label: string;
  width: number;
  height: number;
}) => (
  <View
    testID="store-wifi-indicator"
    accessible
    accessibilityRole="image"
    accessibilityLabel={label}
    accessibilityValue={{ min: 0, max: 3, now: signal.bars }}
    style={storeStatusBarStyles.signalSlot}
  >
    <WifiSignalIcon signal={signal} width={width} height={height} />
  </View>
);

export const StoreStatusConnectionLabel = ({
  statusText,
  statusDotColor,
  statusTextColor,
  fontSize,
}: {
  statusText: string;
  statusDotColor: string;
  statusTextColor: string;
  fontSize: number;
}) => (
  <View style={storeStatusBarStyles.centerSlot}>
    <View
      style={[
        storeStatusBarStyles.statusDot,
        { backgroundColor: statusDotColor },
      ]}
    />
    <Text
      testID="store-connection-label"
      numberOfLines={1}
      ellipsizeMode="tail"
      style={[
        storeStatusBarStyles.statusText,
        { color: statusTextColor, fontSize },
      ]}
    >
      {statusText}
    </Text>
  </View>
);

interface StoreStatusTransferItemProps {
  testID: string;
  accessibilityLabel: string;
  iconName: "arrow-up" | "arrow-down";
  count: number;
  activeColor: string;
  active: boolean;
  activeTextStyle: object;
  arrowSize: number;
  countFontSize: number;
  isRTL: boolean;
}

const StoreStatusTransferItem = ({
  testID,
  accessibilityLabel,
  iconName,
  count,
  activeColor,
  active,
  activeTextStyle,
  arrowSize,
  countFontSize,
  isRTL,
}: StoreStatusTransferItemProps) => (
  <View
    testID={testID}
    accessible
    accessibilityLabel={accessibilityLabel}
    style={[
      storeStatusBarStyles.transferItem,
      { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
    ]}
  >
    <Ionicons
      name={iconName}
      size={arrowSize}
      color={active ? activeColor : "#9CA3AF"}
    />
    <Text
      style={[
        storeStatusBarStyles.counterText,
        { fontSize: countFontSize },
        active
          ? activeTextStyle
          : storeStatusBarStyles.counterIdleText,
      ]}
    >
      {count}
    </Text>
  </View>
);

export const StoreStatusTransfers = ({
  pendingRequestsCount,
  activeDownloadsCount,
  arrowSize,
  countFontSize,
  isRTL,
}: {
  pendingRequestsCount: number;
  activeDownloadsCount: number;
  arrowSize: number;
  countFontSize: number;
  isRTL: boolean;
}) => {
  const { t } = useTranslation();
  return (
    <View
      style={[
        storeStatusBarStyles.transfersSlot,
        { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
      ]}
    >
      <StoreStatusTransferItem
        testID="store-pending-uploads"
        accessibilityLabel={t("addonsStore.pending_requests_label", {
          count: pendingRequestsCount,
        })}
        iconName="arrow-up"
        count={pendingRequestsCount}
        activeColor="#FBBF24"
        active={pendingRequestsCount > 0}
        activeTextStyle={storeStatusBarStyles.pendingActiveText}
        arrowSize={arrowSize}
        countFontSize={countFontSize}
        isRTL={isRTL}
      />
      <StoreStatusTransferItem
        testID="store-active-downloads"
        accessibilityLabel={t("addonsStore.downloading_items_label", {
          count: activeDownloadsCount,
        })}
        iconName="arrow-down"
        count={activeDownloadsCount}
        activeColor="#38BDF8"
        active={activeDownloadsCount > 0}
        activeTextStyle={storeStatusBarStyles.downloadingActiveText}
        arrowSize={arrowSize}
        countFontSize={countFontSize}
        isRTL={isRTL}
      />
    </View>
  );
};

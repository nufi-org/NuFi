import React from "react";
import { StyleSheet, Text, View, useColorScheme } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Circle, Path } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import type {
  SignalStatus,
  StoreConnectionStatus,
} from "@/src/utils/storeStatusLogic";

export interface StoreStatusBarProps {
  connectionStatus: StoreConnectionStatus;
  signal: SignalStatus;
  pendingRequestsCount: number;
  activeDownloadsCount: number;
  autoHideWhenIdle?: boolean;
}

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

  const isIdleConnected =
    connectionStatus === "connected" &&
    pendingRequestsCount === 0 &&
    activeDownloadsCount === 0 &&
    signal.quality !== "weak" &&
    signal.quality !== "offline";

  if (autoHideWhenIdle && isIdleConnected) {
    return null;
  }

  const statusText =
    connectionStatus === "connected"
      ? t("addonsStore.status_connected")
      : connectionStatus === "disconnected"
        ? t("addonsStore.status_disconnected")
        : connectionStatus === "error"
          ? t("addonsStore.status_error")
          : t("addonsStore.status_checking");

  const signalLabel =
    signal.quality === "weak"
      ? t("addonsStore.signal_weak")
      : signal.quality === "good"
        ? t("addonsStore.signal_good")
        : signal.quality === "optimal"
          ? t("addonsStore.signal_optimal")
          : t("addonsStore.signal_offline");

  const statusDotColor =
    connectionStatus === "connected"
      ? "#059669"
      : connectionStatus === "disconnected"
        ? "#D97706"
        : connectionStatus === "error"
          ? "#F59E0B"
          : "#9CA3AF";

  const statusTextColor = isDark
    ? connectionStatus === "disconnected"
      ? "#FCD34D"
      : connectionStatus === "error"
        ? "#FDE68A"
        : "#F4F4F5"
    : connectionStatus === "disconnected"
      ? "#92400E"
      : connectionStatus === "error"
        ? "#B45309"
        : "#0F172A";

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
        styles.bar,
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
      <View
        testID="store-wifi-indicator"
        accessible
        accessibilityRole="image"
        accessibilityLabel={signalLabel}
        accessibilityValue={{ min: 0, max: 3, now: signal.bars }}
        style={styles.signalSlot}
      >
        <WifiSignalIcon signal={signal} width={wifiWidth} height={wifiHeight} />
      </View>

      <View style={styles.centerSlot}>
        <View
          style={[styles.statusDot, { backgroundColor: statusDotColor }]}
        />
        <Text
          testID="store-connection-label"
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[
            styles.statusText,
            {
              color: statusTextColor,
              fontSize,
            },
          ]}
        >
          {statusText}
        </Text>
      </View>

      <View
        style={[
          styles.transfersSlot,
          {
            flexDirection: "row",
            direction: isRTL ? "rtl" : "ltr",
          },
        ]}
      >
        <View
          testID="store-pending-uploads"
          accessible
          accessibilityLabel={t("addonsStore.pending_requests_label", {
            count: pendingRequestsCount,
          })}
          style={[
            styles.transferItem,
            { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
          ]}
        >
          <Ionicons
            name="arrow-up"
            size={arrowSize}
            color={pendingRequestsCount > 0 ? "#FBBF24" : "#9CA3AF"}
          />
          <Text
            style={[
              styles.counterText,
              { fontSize: countFontSize },
              pendingRequestsCount > 0
                ? styles.pendingActiveText
                : styles.counterIdleText,
            ]}
          >
            {pendingRequestsCount}
          </Text>
        </View>

        <View
          testID="store-active-downloads"
          accessible
          accessibilityLabel={t("addonsStore.downloading_items_label", {
            count: activeDownloadsCount,
          })}
          style={[
            styles.transferItem,
            { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
          ]}
        >
          <Ionicons
            name="arrow-down"
            size={arrowSize}
            color={activeDownloadsCount > 0 ? "#38BDF8" : "#9CA3AF"}
          />
          <Text
            style={[
              styles.counterText,
              { fontSize: countFontSize },
              activeDownloadsCount > 0
                ? styles.downloadingActiveText
                : styles.counterIdleText,
            ]}
          >
            {activeDownloadsCount}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    width: "100%",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#18181B",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#27272A",
    gap: 8,
  },
  signalSlot: {
    minWidth: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  centerSlot: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    flexShrink: 0,
  },
  statusText: {
    fontWeight: "600",
    flexShrink: 1,
    textAlign: "center",
  },
  transfersSlot: {
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 10,
    flexShrink: 0,
  },
  transferItem: {
    alignItems: "center",
    gap: 2,
  },
  counterText: {
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  pendingActiveText: {
    color: "#FBBF24",
  },
  downloadingActiveText: {
    color: "#38BDF8",
  },
  counterIdleText: {
    color: "#A1A1AA",
  },
});

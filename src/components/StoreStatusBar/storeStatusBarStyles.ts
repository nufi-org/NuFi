import { StyleSheet } from "react-native";

export const storeStatusBarStyles = StyleSheet.create({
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

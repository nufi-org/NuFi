import { StyleSheet } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

const VALID_IONICON_NAMES = new Set(Object.keys(Ionicons.glyphMap ?? {}));

export const resolveSafeIconName = (
  candidate: string | undefined,
): keyof typeof Ionicons.glyphMap =>
  candidate && VALID_IONICON_NAMES.has(candidate)
    ? (candidate as keyof typeof Ionicons.glyphMap)
    : "cube-outline";

export const styles = StyleSheet.create({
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

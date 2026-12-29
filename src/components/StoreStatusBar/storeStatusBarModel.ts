import type { TFunction } from "i18next";
import type {
  SignalQuality,
  SignalStatus,
  StoreConnectionStatus,
} from "@/src/utils/storeStatusLogic";

const STATUS_TEXT_KEYS: Record<StoreConnectionStatus, string> = {
  connected: "addonsStore.status_connected",
  disconnected: "addonsStore.status_disconnected",
  error: "addonsStore.status_error",
  checking: "addonsStore.status_checking",
};

const SIGNAL_TEXT_KEYS: Record<SignalQuality, string> = {
  weak: "addonsStore.signal_weak",
  good: "addonsStore.signal_good",
  optimal: "addonsStore.signal_optimal",
  offline: "addonsStore.signal_offline",
};

const STATUS_DOT_COLORS: Record<StoreConnectionStatus, string> = {
  connected: "#059669",
  disconnected: "#D97706",
  error: "#F59E0B",
  checking: "#9CA3AF",
};

const STATUS_TEXT_COLORS_DARK: Record<StoreConnectionStatus, string> = {
  connected: "#F4F4F5",
  disconnected: "#FCD34D",
  error: "#FDE68A",
  checking: "#F4F4F5",
};

const STATUS_TEXT_COLORS_LIGHT: Record<StoreConnectionStatus, string> = {
  connected: "#0F172A",
  disconnected: "#92400E",
  error: "#B45309",
  checking: "#0F172A",
};

export function shouldHideStoreStatusBar(params: {
  autoHideWhenIdle: boolean;
  connectionStatus: StoreConnectionStatus;
  pendingRequestsCount: number;
  activeDownloadsCount: number;
  signal: SignalStatus;
}): boolean {
  const { autoHideWhenIdle, connectionStatus, signal } = params;
  if (!autoHideWhenIdle) return false;
  if (connectionStatus !== "connected") return false;
  if (params.pendingRequestsCount !== 0) return false;
  if (params.activeDownloadsCount !== 0) return false;
  if (signal.quality === "weak" || signal.quality === "offline") return false;
  return true;
}

export function resolveStoreStatusBarLabels(params: {
  connectionStatus: StoreConnectionStatus;
  signalQuality: SignalQuality;
  isDark: boolean;
  t: TFunction;
}) {
  const { connectionStatus, signalQuality, isDark, t } = params;
  const colors = isDark ? STATUS_TEXT_COLORS_DARK : STATUS_TEXT_COLORS_LIGHT;
  return {
    statusText: t(STATUS_TEXT_KEYS[connectionStatus]),
    signalLabel: t(SIGNAL_TEXT_KEYS[signalQuality]),
    statusDotColor: STATUS_DOT_COLORS[connectionStatus],
    statusTextColor: colors[connectionStatus],
  };
}

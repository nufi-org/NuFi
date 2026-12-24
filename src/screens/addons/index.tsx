import React, { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useColorScheme,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import AddonErrorBoundary from "../../components/AddonErrorBoundary";
import StoreCategoryGrid from "../../components/StoreCategoryGrid";
import StoreItemDetailsModal from "../../components/StoreItemDetailsModal";
import StoreStatusBar from "../../components/StoreStatusBar";
import {
  ADDON_CATALOG_URL,
  getAddonScreenPlacements,
  resolveAddonDefaultScreen,
} from "../../utils/addonManager";
import {
  countAddonsByCategory,
  filterAddonsByCategory,
  getStoreCategoryDescriptor,
  resolveStoreCategory,
  type StoreCategoryId,
} from "../../utils/storeCategories";
import {
  resolveLiveStoreImageUrl,
  resolveStoreItemTypeKey,
} from "../../utils/storeItemMetadata";
import {
  classifySignalQuality,
  countActiveDownloads,
  resolveStoreConnectionStatus,
} from "../../utils/storeStatusLogic";
import { AddonStoreCard } from "./AddonStoreCard";
import { useAddonsStoreController } from "./catalogActions";
import {
  buildStoreLabels,
  getAddonMessage,
  getAddonScreenDestination,
  getDeliveryTarget,
  getLocalizedText,
  type StoreAddon,
} from "./localizationAndRouting";

const StoreEmptyState = ({
  selectedCategoryDescriptor,
  hasCatalogItems,
  cardBg,
  cardBorder,
  mutedText,
  onClearCategory,
  onRetry,
  t,
}: {
  selectedCategoryDescriptor?: ReturnType<typeof getStoreCategoryDescriptor>;
  hasCatalogItems: boolean;
  cardBg: string;
  cardBorder: string;
  mutedText: string;
  onClearCategory: () => void;
  onRetry: () => void;
  t: (key: string) => string;
}) => {
  if (selectedCategoryDescriptor) {
    return (
      <View
        testID="store-category-empty"
        style={[
          styles.emptyCard,
          { backgroundColor: cardBg, borderColor: cardBorder },
        ]}
      >
        <Text style={[styles.emptyText, { color: mutedText }]}>
          {t(selectedCategoryDescriptor.emptyKey)}
        </Text>
        <TouchableOpacity
          testID="store-category-empty-reset"
          accessibilityRole="button"
          accessibilityLabel={t("addonsStore.all_categories")}
          style={styles.emptyResetBtn}
          onPress={onClearCategory}
        >
          <Text style={styles.btnText}>{t("addonsStore.all_categories")}</Text>
        </TouchableOpacity>
      </View>
    );
  }
  if (hasCatalogItems) return null;
  return (
    <View
      testID="store-offline-empty"
      style={[
        styles.emptyCard,
        { backgroundColor: cardBg, borderColor: cardBorder },
      ]}
    >
      <Text style={[styles.emptyText, { color: mutedText }]}>
        {t("addonsStore.offline_no_catalog")}
      </Text>
      <TouchableOpacity
        testID="store-retry-button"
        accessibilityRole="button"
        accessibilityLabel={t("addonsStore.retry")}
        style={styles.emptyResetBtn}
        onPress={onRetry}
      >
        <Text style={styles.btnText}>{t("addonsStore.retry")}</Text>
      </TouchableOpacity>
    </View>
  );
};

const StoreLoadingView = ({
  surfaceBg,
  isDark,
  connectionStatus,
  signalStatus,
  pendingRequestsCount,
  activeDownloadsCount,
  loadingText,
}: {
  surfaceBg: string;
  isDark: boolean;
  connectionStatus: ReturnType<typeof resolveStoreConnectionStatus>;
  signalStatus: ReturnType<typeof classifySignalQuality>;
  pendingRequestsCount: number;
  activeDownloadsCount: number;
  loadingText: string;
}) => (
  <View style={[styles.container, { backgroundColor: surfaceBg }]}>
    <StoreStatusBar
      connectionStatus={connectionStatus}
      signal={signalStatus}
      pendingRequestsCount={pendingRequestsCount}
      activeDownloadsCount={activeDownloadsCount}
    />
    <View style={[styles.center, { backgroundColor: surfaceBg }]}>
      <ActivityIndicator size="large" color="#059669" />
      <Text
        style={[
          styles.loadingText,
          { color: isDark ? "#F4F4F5" : "#0F172A" },
        ]}
      >
        {loadingText}
      </Text>
    </View>
  </View>
);

const StoreAddonListItem = ({
  item,
  controller,
  labels,
  activeLanguage,
  isRTL,
  isDark,
  onHide,
  onOpenDetails,
}: {
  item: StoreAddon;
  controller: ReturnType<typeof useAddonsStoreController>;
  labels: ReturnType<typeof buildStoreLabels>;
  activeLanguage: string;
  isRTL: boolean;
  isDark: boolean;
  onHide: (id: string) => void;
  onOpenDetails: (item: StoreAddon) => void;
}) => {
  const isInstalled = controller.installed[item.id]?.installed;
  const installedVersion = controller.installed[item.id]?.addon?.version;
  const deliveryTarget = getDeliveryTarget(item);
  const categoryDescriptor = getStoreCategoryDescriptor(
    resolveStoreCategory(item, deliveryTarget),
  );
  const standaloneWidget = controller.standaloneWidgets[item.id];
  const requestedScreen = standaloneWidget
    ? resolveAddonDefaultScreen(standaloneWidget)
    : "";
  const targetScreen = requestedScreen
    ? getAddonScreenDestination(requestedScreen).screenId
    : "";

  return (
    <AddonErrorBoundary
      addonId={item.id}
      fallbackMessage={labels.renderError}
      retryLabel={labels.retry}
      hideLabel={labels.hide}
      removeLabel={labels.remove}
      onHide={() => onHide(item.id)}
      onRemove={
        isInstalled ? () => void controller.handleDelete(item) : undefined
      }
    >
      <AddonStoreCard
        item={item}
        installed={isInstalled}
        installedVersion={installedVersion}
        updateAvailable={
          isInstalled &&
          typeof item.version === "string" &&
          item.version !== "unknown" &&
          typeof installedVersion === "string" &&
          installedVersion !== item.version
        }
        progress={controller.progress[item.id]}
        networkAvailable={controller.networkState === "online"}
        isRTL={isRTL}
        language={activeLanguage}
        imageUrl={resolveLiveStoreImageUrl(item, ADDON_CATALOG_URL)}
        fallbackIconName={
          typeof item.icon === "string" && item.icon.trim()
            ? item.icon
            : categoryDescriptor.iconName
        }
        accentColor={categoryDescriptor.accentColor}
        showQuickAdd={
          isInstalled &&
          deliveryTarget === "standalone_widget" &&
          standaloneWidget !== undefined
        }
        placedOnScreen={
          targetScreen !== "" &&
          standaloneWidget !== undefined &&
          getAddonScreenPlacements(standaloneWidget, targetScreen).length > 0
        }
        labels={labels}
        isDark={isDark}
        onOpenDetails={onOpenDetails}
        onDownload={(addon) => void controller.handleDownload(addon)}
        onDelete={(addon) => void controller.handleDelete(addon)}
        onQuickAdd={(addon) => void controller.handleQuickAdd(addon)}
      />
    </AddonErrorBoundary>
  );
};

const StoreDetailsModalHost = ({
  detailsAddon,
  controller,
  labels,
  activeLanguage,
  onClose,
  t,
}: {
  detailsAddon: StoreAddon | null;
  controller: ReturnType<typeof useAddonsStoreController>;
  labels: ReturnType<typeof buildStoreLabels>;
  activeLanguage: string;
  onClose: () => void;
  t: (key: string) => string;
}) => {
  if (!detailsAddon) return null;
  const deliveryTarget = getDeliveryTarget(detailsAddon);
  const category = resolveStoreCategory(detailsAddon, deliveryTarget);
  const descriptor = getStoreCategoryDescriptor(category);
  const localized = getLocalizedText(detailsAddon, activeLanguage);

  return (
    <StoreItemDetailsModal
      visible
      onClose={onClose}
      name={localized.title}
      description={localized.description}
      imageUrl={resolveLiveStoreImageUrl(detailsAddon, ADDON_CATALOG_URL)}
      fallbackIconName={
        typeof detailsAddon.icon === "string" && detailsAddon.icon.trim()
          ? detailsAddon.icon
          : descriptor.iconName
      }
      accentColor={descriptor.accentColor}
      categoryLabel={t(descriptor.titleKey)}
      itemTypeLabel={t(
        resolveStoreItemTypeKey(detailsAddon, category, deliveryTarget),
      )}
      sizeBytes={detailsAddon.sizeBytes}
      requiresNetwork={Boolean(detailsAddon.requiresNetwork)}
      networkAvailable={controller.networkState === "online"}
      networkMessage={
        getAddonMessage(detailsAddon, "internetRequired", activeLanguage) ??
        labels.requiresNetwork
      }
      version={detailsAddon.version}
      installed={Boolean(controller.installed[detailsAddon.id]?.installed)}
      installedVersion={controller.installed[detailsAddon.id]?.addon?.version}
    />
  );
};

const computeStatusProps = (
  controller: ReturnType<typeof useAddonsStoreController>,
) => {
  const connectionStatus = resolveStoreConnectionStatus({
    isChecking: controller.networkState === "checking",
    isOnline:
      controller.networkState === "online"
        ? true
        : controller.signalTelemetry.isOnline,
    catalogNetworkOk: controller.networkState === "online",
    hasHttpOrServerError: controller.storeError,
  });
  const signalStatus = classifySignalQuality({
    isOnline:
      connectionStatus === "connected"
        ? true
        : connectionStatus === "disconnected"
          ? false
          : controller.signalTelemetry.isOnline,
    latencyMs: controller.signalTelemetry.latencyMs,
    effectiveType: controller.signalTelemetry.effectiveType,
    downlinkMbps: controller.signalTelemetry.downlinkMbps,
  });
  return {
    connectionStatus,
    signalStatus,
    activeDownloadsCount: countActiveDownloads(controller.progress),
  };
};

const computeCatalogViewState = (
  addons: StoreAddon[],
  hiddenAddonIds: Record<string, boolean>,
  selectedCategory: StoreCategoryId | null,
) => {
  const visibleAddons = addons.filter((addon) => !hiddenAddonIds[addon.id]);
  return {
    categoryCounts: countAddonsByCategory(visibleAddons, getDeliveryTarget),
    filteredAddons: filterAddonsByCategory(
      visibleAddons,
      selectedCategory,
      getDeliveryTarget,
    ),
    selectedCategoryDescriptor: selectedCategory
      ? getStoreCategoryDescriptor(selectedCategory)
      : undefined,
  };
};

export default function AddonsStoreScreen() {
  const { t, i18n } = useTranslation();
  const isDark = useColorScheme() !== "light";
  const router = useRouter();
  const activeLanguage = i18n.resolvedLanguage ?? i18n.language;
  const isRTL = i18n.dir() === "rtl";

  const [selectedCategory, setSelectedCategory] =
    useState<StoreCategoryId | null>(null);
  const [detailsAddon, setDetailsAddon] = useState<StoreAddon | null>(null);
  const [hiddenAddonIds, setHiddenAddonIds] = useState<Record<string, boolean>>(
    {},
  );

  const controller = useAddonsStoreController({ t, activeLanguage, router });
  const labels = buildStoreLabels(t);
  const statusProps = computeStatusProps(controller);
  const { categoryCounts, filteredAddons, selectedCategoryDescriptor } =
    computeCatalogViewState(controller.addons, hiddenAddonIds, selectedCategory);

  const surfaceBg = isDark ? "#09090B" : "#F8FAFC";
  const cardBg = isDark ? "#18181B" : "#FFFFFF";
  const cardBorder = isDark ? "#27272A" : "#E2E8F0";
  const mutedText = isDark ? "#D4D4D8" : "#475569";

  if (controller.loading) {
    return (
      <StoreLoadingView
        surfaceBg={surfaceBg}
        isDark={isDark}
        connectionStatus={statusProps.connectionStatus}
        signalStatus={statusProps.signalStatus}
        pendingRequestsCount={controller.pendingRequestsCount}
        activeDownloadsCount={statusProps.activeDownloadsCount}
        loadingText={t("addonsStore.loading_store")}
      />
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: surfaceBg }]}>
      <StoreStatusBar
        connectionStatus={statusProps.connectionStatus}
        signal={statusProps.signalStatus}
        pendingRequestsCount={controller.pendingRequestsCount}
        activeDownloadsCount={statusProps.activeDownloadsCount}
      />
      <FlatList
        style={styles.list}
        contentContainerStyle={styles.listContent}
        data={filteredAddons}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <StoreCategoryGrid
            selectedCategory={selectedCategory}
            counts={categoryCounts}
            onSelectCategory={setSelectedCategory}
          />
        }
        ListEmptyComponent={
          <StoreEmptyState
            selectedCategoryDescriptor={selectedCategoryDescriptor}
            hasCatalogItems={controller.addons.length > 0}
            cardBg={cardBg}
            cardBorder={cardBorder}
            mutedText={mutedText}
            onClearCategory={() => setSelectedCategory(null)}
            onRetry={controller.retryFetchCatalog}
            t={t}
          />
        }
        renderItem={({ item }) => (
          <StoreAddonListItem
            item={item}
            controller={controller}
            labels={labels}
            activeLanguage={activeLanguage}
            isRTL={isRTL}
            isDark={isDark}
            onHide={(id) =>
              setHiddenAddonIds((prev) => ({ ...prev, [id]: true }))
            }
            onOpenDetails={setDetailsAddon}
          />
        )}
      />
      <StoreDetailsModalHost
        detailsAddon={detailsAddon}
        controller={controller}
        labels={labels}
        activeLanguage={activeLanguage}
        onClose={() => setDetailsAddon(null)}
        t={t}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#121212" },
  list: { flex: 1 },
  listContent: { padding: 16 },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#121212",
  },
  loadingText: { color: "#fff", marginTop: 10 },
  emptyCard: {
    backgroundColor: "#1e1e1e",
    padding: 18,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#27272A",
    alignItems: "center",
    gap: 12,
  },
  emptyText: {
    color: "#D4D4D8",
    fontSize: 13.5,
    textAlign: "center",
    lineHeight: 20,
  },
  emptyResetBtn: {
    backgroundColor: "#059669",
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: "center",
  },
  btnText: { color: "#fff", fontWeight: "700" },
});

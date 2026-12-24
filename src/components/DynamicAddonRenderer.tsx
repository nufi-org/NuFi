import AddonErrorBoundary from "@/src/components/AddonErrorBoundary";
import type { InstalledStandaloneWidget } from "@/src/utils/addonManager";
import type { WidgetSize } from "@/src/store/customizationStore";
import { useProportionalScale } from "@/src/utils/scaling";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import {
  hideStandaloneAddonSafely,
  isStaticWebRender,
} from "./addonRuntimeCache";
import {
  AddonActionsSection,
  AddonCollectionViewerSection,
  AddonRemoteMetricsSection,
  AddonScalarConfigSection,
  createAddonFontScaler,
} from "./addonSections";
import { useDynamicAddonController } from "./useDynamicAddonController";

export { isStaticWebRender };

export interface DynamicAddonRendererProps {
  widget: InstalledStandaloneWidget;
  instanceId?: string;
  size?: WidgetSize;
  screenId?: string;
  onHide: () => void;
}

const DynamicAddonContent = ({
  widget,
  size,
}: Pick<DynamicAddonRendererProps, "widget" | "size">) => {
  const { responsiveSize } = useProportionalScale();
  const scaleFont = createAddonFontScaler(responsiveSize);
  const vm = useDynamicAddonController(widget, size);
  const textAlign = vm.isRTL ? "right" : "left";

  const body =
    vm.renderKind === "action_button" ? (
      <>
        {vm.description ? (
          <Text
            numberOfLines={vm.isCompact ? 1 : 2}
            style={{
              fontSize: scaleFont(12),
              marginBottom: responsiveSize(8, { min: 6, max: 10 }),
              textAlign,
            }}
            className="text-zinc-600 dark:text-zinc-300"
          >
            {vm.description}
          </Text>
        ) : null}
        <AddonActionsSection
          model={vm.actionsModel}
          responsiveSize={responsiveSize}
          scaleFont={scaleFont}
        />
      </>
    ) : (
      <>
        {vm.description ? (
          <Text
            numberOfLines={vm.isCompact ? 2 : undefined}
            style={{
              fontSize: scaleFont(vm.isCompact ? 12 : 13),
              lineHeight: scaleFont(vm.isCompact ? 17 : 19),
              textAlign,
            }}
            className="text-gray-600 dark:text-gray-300"
          >
            {vm.description}
          </Text>
        ) : null}
        <AddonRemoteMetricsSection
          model={vm.remoteMetricsModel}
          responsiveSize={responsiveSize}
          scaleFont={scaleFont}
        />
        <AddonCollectionViewerSection
          model={vm.collectionModel}
          responsiveSize={responsiveSize}
          scaleFont={scaleFont}
        />
        <AddonScalarConfigSection
          model={vm.scalarConfigModel}
          responsiveSize={responsiveSize}
          scaleFont={scaleFont}
        />
        {vm.dataSourceValues.map((value) => (
          <Text
            key={`${vm.widgetId}-${value}`}
            style={{ fontSize: scaleFont(12), textAlign }}
            className="mt-2 text-gray-500 dark:text-gray-400"
          >
            {value}
          </Text>
        ))}
        {vm.dataSourceFailed ? (
          <Text
            style={{ fontSize: scaleFont(12), textAlign }}
            className="mt-2 text-amber-700 dark:text-amber-300"
          >
            {vm.dataSourceErrorLabel}
          </Text>
        ) : null}
        <AddonActionsSection
          model={vm.actionsModel}
          responsiveSize={responsiveSize}
          scaleFont={scaleFont}
        />
      </>
    );

  return (
    <View
      testID={`addon-widget-${vm.widgetId}`}
      style={{
        direction: vm.isRTL ? "rtl" : "ltr",
        marginBottom: responsiveSize(12, { min: 8, max: 16 }),
        padding: responsiveSize(vm.isCompact ? 10 : 16, {
          min: vm.isCompact ? 8 : 12,
          max: vm.isCompact ? 14 : 20,
        }),
      }}
      className="rounded-xl border border-zinc-100 bg-white shadow-sm dark:border-zinc-700/70 dark:bg-zinc-800"
    >
      <View className="mb-1 flex-row items-center justify-between gap-2">
        <Text
          numberOfLines={vm.isCompact ? 1 : 2}
          style={{ fontSize: scaleFont(vm.isCompact ? 14 : 16), textAlign }}
          className="flex-1 font-semibold text-black dark:text-white"
        >
          {vm.title}
        </Text>
        {vm.hasEndpoint ? (
          <Pressable
            testID={`addon-refresh-${vm.widgetId}`}
            accessibilityRole="button"
            accessibilityLabel={vm.refreshAccessibilityLabel}
            onPress={vm.onRefresh}
            disabled={vm.isLoadingRemote}
            className="h-8 w-8 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-700"
          >
            {vm.isLoadingRemote ? (
              <ActivityIndicator size="small" />
            ) : (
              <Ionicons name="refresh" size={16} color="#059669" />
            )}
          </Pressable>
        ) : null}
      </View>

      {vm.networkNotice ? (
        <View className="mb-2 flex-row items-center gap-2">
          {vm.showNetworkSpinner ? <ActivityIndicator size="small" /> : null}
          <Text
            style={{ fontSize: scaleFont(12), textAlign }}
            className="text-xs text-amber-700 dark:text-amber-300"
          >
            {vm.networkNotice}
          </Text>
        </View>
      ) : null}

      {body}

      {vm.actionNotice ? (
        <Text
          style={{ fontSize: scaleFont(12), textAlign }}
          className="mt-2 text-amber-700 dark:text-amber-300"
        >
          {vm.actionNotice}
        </Text>
      ) : null}
    </View>
  );
};

const DynamicAddonRenderer = ({
  widget,
  instanceId,
  size,
  screenId,
  onHide,
}: DynamicAddonRendererProps) => {
  const { t } = useTranslation();
  const [hideFailed, setHideFailed] = useState(false);

  const handleHide = () => {
    void hideStandaloneAddonSafely({
      widgetId: widget.id,
      screenId,
      instanceId,
      onHide,
    }).then((ok) => setHideFailed(!ok));
  };

  return (
    <>
      <AddonErrorBoundary
        addonId={widget.id}
        fallbackMessage={t("addonsStore.render_error", {
          defaultValue: "This add-on could not be displayed.",
        })}
        retryLabel={t("addonsStore.retry", { defaultValue: "Retry" })}
        hideLabel={t("addonsStore.hide", { defaultValue: "Hide" })}
        removeLabel={t("addonsStore.delete_btn")}
        onHide={handleHide}
      >
        <DynamicAddonContent widget={widget} size={size} />
      </AddonErrorBoundary>
      {hideFailed ? (
        <Text className="mb-3 text-xs text-amber-700 dark:text-amber-300">
          {t("customization.placementError")}
        </Text>
      ) : null}
    </>
  );
};

export default DynamicAddonRenderer;

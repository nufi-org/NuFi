import AddonErrorBoundary from "@/src/components/AddonErrorBoundary";
import type { InstalledStandaloneWidget } from "@/src/utils/addonManager";
import type { WidgetSize } from "@/src/store/customizationStore";
import { useProportionalScale } from "@/src/utils/scaling";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import {
  hideStandaloneAddonSafely,
  isStaticWebRender,
} from "./addonRuntimeCache";
import { createAddonFontScaler } from "./addonSections";
import {
  AddonActionButtonBody,
  AddonActionNotice,
  AddonDetailedBody,
  AddonHeaderRow,
  AddonNetworkNotice,
} from "./dynamicAddonRendererParts";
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
  const body =
    vm.renderKind === "action_button" ? (
      <AddonActionButtonBody
        vm={vm}
        scaleFont={scaleFont}
        responsiveSize={responsiveSize}
      />
    ) : (
      <AddonDetailedBody
        vm={vm}
        scaleFont={scaleFont}
        responsiveSize={responsiveSize}
      />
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
      <AddonHeaderRow vm={vm} scaleFont={scaleFont} />
      <AddonNetworkNotice vm={vm} scaleFont={scaleFont} />
      {body}
      <AddonActionNotice vm={vm} scaleFont={scaleFont} />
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

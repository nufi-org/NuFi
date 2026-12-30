import type React from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import type { ResponsiveSizeFn } from "./addonSections";
import {
  AddonActionsSection,
  AddonCollectionViewerSection,
  AddonRemoteMetricsSection,
  AddonScalarConfigSection,
} from "./addonSections";
import type { DynamicAddonViewModel } from "./useDynamicAddonController";

interface TextScaleProps {
  vm: DynamicAddonViewModel;
  scaleFont: (fontSize: number) => number;
}

export function AddonDescriptionText({
  vm,
  scaleFont,
  responsiveSize,
}: TextScaleProps & { responsiveSize: ResponsiveSizeFn }) {
  if (!vm.description) return null;
  const textAlign = vm.isRTL ? "right" : "left";
  if (vm.renderKind === "action_button") {
    return (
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
    );
  }
  return (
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
  );
}

export function AddonHeaderRow({
  vm,
  scaleFont,
}: TextScaleProps) {
  const textAlign = vm.isRTL ? "right" : "left";
  return (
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
  );
}

export function AddonNetworkNotice({
  vm,
  scaleFont,
}: TextScaleProps) {
  if (!vm.networkNotice) return null;
  const textAlign = vm.isRTL ? "right" : "left";
  return (
    <View className="mb-2 flex-row items-center gap-2">
      {vm.showNetworkSpinner ? <ActivityIndicator size="small" /> : null}
      <Text
        style={{ fontSize: scaleFont(12), textAlign }}
        className="text-xs text-amber-700 dark:text-amber-300"
      >
        {vm.networkNotice}
      </Text>
    </View>
  );
}

export function AddonActionButtonBody({
  vm,
  scaleFont,
  responsiveSize,
}: TextScaleProps & { responsiveSize: ResponsiveSizeFn }) {
  return (
    <>
      <AddonDescriptionText
        vm={vm}
        scaleFont={scaleFont}
        responsiveSize={responsiveSize}
      />
      <AddonActionsSection
        model={vm.actionsModel}
        responsiveSize={responsiveSize}
        scaleFont={scaleFont}
      />
    </>
  );
}

export function AddonDetailedBody({
  vm,
  scaleFont,
  responsiveSize,
}: TextScaleProps & { responsiveSize: ResponsiveSizeFn }) {
  const textAlign = vm.isRTL ? "right" : "left";
  return (
    <>
      <AddonDescriptionText
        vm={vm}
        scaleFont={scaleFont}
        responsiveSize={responsiveSize}
      />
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
}

export function AddonActionNotice({
  vm,
  scaleFont,
}: TextScaleProps) {
  if (!vm.actionNotice) return null;
  const textAlign = vm.isRTL ? "right" : "left";
  return (
    <Text
      style={{ fontSize: scaleFont(12), textAlign }}
      className="mt-2 text-amber-700 dark:text-amber-300"
    >
      {vm.actionNotice}
    </Text>
  );
}

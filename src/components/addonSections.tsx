import React from "react";
import { Pressable, Text, View } from "react-native";
import {
  AddonCollectionDisplay,
  AddonCollectionPager,
} from "./addonCollectionParts";
import {
  AddonMetricsGrid,
  AddonMetricsLoadingRow,
  AddonMetricsStatusMessages,
} from "./addonRemoteMetricsParts";
import type {
  AddonActionsViewModel,
  AddonCollectionViewModel,
  AddonRemoteMetricsViewModel,
  AddonScalarConfigViewModel,
  ResponsiveSizeFn,
} from "./addonSectionsTypes";

export type {
  AddonActionsViewModel,
  AddonCollectionViewModel,
  AddonRemoteMetricsViewModel,
  AddonScalarConfigViewModel,
  ResponsiveSizeFn,
} from "./addonSectionsTypes";

export const FONT_SCALE_BOUNDS = {
  minFloor: 10,
  deltaBelow: 2,
  deltaAbove: 2,
} as const;

export const createAddonFontScaler =
  (responsiveSize: ResponsiveSizeFn) =>
  (fontSize: number): number =>
    responsiveSize(fontSize, {
      min: Math.max(FONT_SCALE_BOUNDS.minFloor, fontSize - FONT_SCALE_BOUNDS.deltaBelow),
      max: fontSize + FONT_SCALE_BOUNDS.deltaAbove,
    });

export const AddonActionsSection = ({
  model,
  responsiveSize,
  scaleFont,
}: {
  model: AddonActionsViewModel;
  responsiveSize: ResponsiveSizeFn;
  scaleFont: (fontSize: number) => number;
}) => {
  if (model.labels.length === 0) return null;
  const containerClass = model.primary
    ? "justify-center rounded-xl bg-emerald-600"
    : "justify-center rounded-xl border border-emerald-600 bg-emerald-50/40 dark:border-emerald-500/60 dark:bg-emerald-950/30";
  const labelClass = model.primary
    ? "text-center font-semibold text-white"
    : "text-center font-semibold text-emerald-700 dark:text-lime-400";

  return (
    <View
      style={{
        marginTop: model.primary ? 0 : responsiveSize(10, { min: 8, max: 14 }),
        gap: responsiveSize(8, { min: 6, max: 10 }),
      }}
    >
      {model.labels.map((label, index) => (
        <Pressable
          key={`${model.widgetId}-action-${index}`}
          testID={`addon-action-${model.widgetId}-${index}`}
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={() => model.onInvoke(index)}
          style={{
            minHeight: responsiveSize(model.isCompact ? 38 : 42, {
              min: 36,
              max: 48,
            }),
            paddingHorizontal: responsiveSize(12, { min: 10, max: 16 }),
            paddingVertical: responsiveSize(8, { min: 6, max: 10 }),
          }}
          className={containerClass}
        >
          <Text
            numberOfLines={1}
            style={{ fontSize: scaleFont(model.isCompact ? 13 : 14) }}
            className={labelClass}
          >
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
};

export const AddonRemoteMetricsSection = ({
  model,
  responsiveSize,
  scaleFont,
}: {
  model: AddonRemoteMetricsViewModel;
  responsiveSize: ResponsiveSizeFn;
  scaleFont: (fontSize: number) => number;
}) => {
  if (!model.visible) return null;
  const showLoading = model.loading && model.metrics.length === 0;
  const hasMetrics = model.metrics.length > 0;
  return (
    <View
      style={{
        marginTop: responsiveSize(8, { min: 6, max: 12 }),
        gap: responsiveSize(8, { min: 6, max: 10 }),
      }}
    >
      {showLoading ? (
        <AddonMetricsLoadingRow
          loadingLabel={model.loadingLabel}
          scaleFont={scaleFont}
        />
      ) : null}
      {hasMetrics ? (
        <AddonMetricsGrid
          model={model}
          responsiveSize={responsiveSize}
          scaleFont={scaleFont}
        />
      ) : null}
      <AddonMetricsStatusMessages model={model} scaleFont={scaleFont} />
    </View>
  );
};

export const AddonCollectionViewerSection = ({
  model,
  responsiveSize,
  scaleFont,
}: {
  model: AddonCollectionViewModel | null;
  responsiveSize: ResponsiveSizeFn;
  scaleFont: (fontSize: number) => number;
}) => {
  if (!model) return null;
  return (
    <View
      style={{
        marginTop: responsiveSize(8, { min: 6, max: 12 }),
        padding: responsiveSize(model.isCompact ? 10 : 12, { min: 8, max: 14 }),
        gap: responsiveSize(6, { min: 4, max: 8 }),
      }}
      className="rounded-xl border border-emerald-500/20 bg-emerald-50/50 dark:border-emerald-400/20 dark:bg-emerald-950/25"
    >
      <AddonCollectionDisplay model={model} scaleFont={scaleFont} />
      <AddonCollectionPager model={model} scaleFont={scaleFont} />
    </View>
  );
};

export const AddonScalarConfigSection = ({
  model,
  responsiveSize,
  scaleFont,
}: {
  model: AddonScalarConfigViewModel;
  responsiveSize: ResponsiveSizeFn;
  scaleFont: (fontSize: number) => number;
}) => {
  if (model.entries.length === 0) return null;
  const textAlign = model.isRTL ? "right" : "left";

  return (
    <View
      style={{
        marginTop: responsiveSize(8, { min: 6, max: 12 }),
        flexDirection: "row",
        flexWrap: "wrap",
        gap: responsiveSize(6, { min: 4, max: 8 }),
      }}
    >
      {model.entries.map((entry) => (
        <View
          key={`${model.widgetId}-cfg-${entry.key}`}
          className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-900/50"
        >
          <Text
            style={{ fontSize: scaleFont(11), textAlign }}
            className="text-zinc-500 dark:text-zinc-400"
          >
            {entry.label}
          </Text>
          <Text
            style={{ fontSize: scaleFont(13), textAlign }}
            className="font-semibold text-zinc-900 dark:text-white"
          >
            {entry.value}
          </Text>
        </View>
      ))}
    </View>
  );
};

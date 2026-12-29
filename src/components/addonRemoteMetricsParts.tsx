import React from "react";
import { ActivityIndicator, Text, View } from "react-native";
import type {
  AddonRemoteMetricsViewModel,
  ResponsiveSizeFn,
} from "./addonSectionsTypes";
import type { AddonMetricItem } from "@/src/utils/addonRuntime";

export function AddonMetricsLoadingRow(props: {
  loadingLabel: string;
  scaleFont: (fontSize: number) => number;
}) {
  return (
    <View className="flex-row items-center gap-2 py-2">
      <ActivityIndicator size="small" />
      <Text
        style={{ fontSize: props.scaleFont(12) }}
        className="text-zinc-500 dark:text-zinc-400"
      >
        {props.loadingLabel}
      </Text>
    </View>
  );
}

function AddonMetricTile(props: {
  model: AddonRemoteMetricsViewModel;
  metric: AddonMetricItem;
  responsiveSize: ResponsiveSizeFn;
  scaleFont: (fontSize: number) => number;
}) {
  const { model, metric, responsiveSize, scaleFont } = props;
  const textAlign = model.isRTL ? "right" : "left";
  const formattedValue = metric.unit
    ? `${metric.value} ${metric.unit}`
    : metric.value;
  return (
    <View
      style={{
        flexGrow: 1,
        minWidth: model.isCompact ? "45%" : "44%",
        paddingHorizontal: responsiveSize(model.isCompact ? 8 : 12, {
          min: 8,
          max: 14,
        }),
        paddingVertical: responsiveSize(model.isCompact ? 6 : 10, {
          min: 6,
          max: 12,
        }),
      }}
      className="rounded-xl border border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900/60"
    >
      <Text
        numberOfLines={1}
        style={{ fontSize: scaleFont(11), textAlign }}
        className="text-zinc-500 dark:text-zinc-400"
      >
        {metric.label}
      </Text>
      <Text
        numberOfLines={1}
        style={{ fontSize: scaleFont(model.isCompact ? 14 : 16), textAlign }}
        className="mt-0.5 font-bold text-zinc-900 dark:text-white"
      >
        {formattedValue}
      </Text>
    </View>
  );
}

export function AddonMetricsGrid(props: {
  model: AddonRemoteMetricsViewModel;
  responsiveSize: ResponsiveSizeFn;
  scaleFont: (fontSize: number) => number;
}) {
  const { model, responsiveSize, scaleFont } = props;
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        gap: responsiveSize(8, { min: 6, max: 10 }),
      }}
    >
      {model.metrics.map((metric) => (
        <AddonMetricTile
          key={`${model.widgetId}-metric-${metric.key}`}
          model={model}
          metric={metric}
          responsiveSize={responsiveSize}
          scaleFont={scaleFont}
        />
      ))}
    </View>
  );
}

export function AddonMetricsStatusMessages(props: {
  model: AddonRemoteMetricsViewModel;
  scaleFont: (fontSize: number) => number;
}) {
  const { model, scaleFont } = props;
  const textAlign = model.isRTL ? "right" : "left";
  const showUpdated = !model.loading && !model.failed && Boolean(model.updatedLabel);
  return (
    <>
      {model.failed ? (
        <Text
          style={{ fontSize: scaleFont(12), textAlign }}
          className="text-amber-700 dark:text-amber-300"
        >
          {model.errorLabel}
        </Text>
      ) : null}
      {showUpdated ? (
        <Text
          style={{ fontSize: scaleFont(11), textAlign }}
          className="text-zinc-400 dark:text-zinc-500"
        >
          {model.updatedLabel}
        </Text>
      ) : null}
    </>
  );
}

import React from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import type {
  AddonCollectionItem,
  AddonDisplayText,
  AddonMetricItem,
} from "@/src/utils/addonRuntime";

export type ResponsiveSizeFn = (
  base: number,
  bounds?: { min?: number; max?: number },
) => number;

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

export interface AddonActionsViewModel {
  widgetId: string;
  labels: string[];
  primary: boolean;
  isCompact: boolean;
  onInvoke: (index: number) => void;
}

export interface AddonRemoteMetricsViewModel {
  widgetId: string;
  visible: boolean;
  loading: boolean;
  failed: boolean;
  isCached: boolean;
  loadingLabel: string;
  errorLabel: string;
  updatedLabel?: string;
  metrics: AddonMetricItem[];
  isCompact: boolean;
  isRTL: boolean;
}

export interface AddonCollectionViewModel {
  widgetId: string;
  item: AddonCollectionItem;
  display: AddonDisplayText;
  extraEntries: { key: string; label: string }[];
  safeIndex: number;
  total: number;
  prevLabel: string;
  nextLabel: string;
  counterLabel: string;
  isCompact: boolean;
  isRTL: boolean;
  onCycle: (delta: number) => void;
}

export interface AddonScalarConfigViewModel {
  widgetId: string;
  entries: AddonMetricItem[];
  isRTL: boolean;
}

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
  const textAlign = model.isRTL ? "right" : "left";

  return (
    <View
      style={{
        marginTop: responsiveSize(8, { min: 6, max: 12 }),
        gap: responsiveSize(8, { min: 6, max: 10 }),
      }}
    >
      {model.loading && model.metrics.length === 0 ? (
        <View className="flex-row items-center gap-2 py-2">
          <ActivityIndicator size="small" />
          <Text
            style={{ fontSize: scaleFont(12) }}
            className="text-zinc-500 dark:text-zinc-400"
          >
            {model.loadingLabel}
          </Text>
        </View>
      ) : null}

      {model.metrics.length > 0 ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: responsiveSize(8, { min: 6, max: 10 }),
          }}
        >
          {model.metrics.map((metric) => {
            const formattedValue = metric.unit
              ? `${metric.value} ${metric.unit}`
              : metric.value;
            return (
              <View
                key={`${model.widgetId}-metric-${metric.key}`}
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
          })}
        </View>
      ) : null}

      {model.failed ? (
        <Text
          style={{ fontSize: scaleFont(12), textAlign }}
          className="text-amber-700 dark:text-amber-300"
        >
          {model.errorLabel}
        </Text>
      ) : null}

      {!model.loading && !model.failed && model.updatedLabel ? (
        <Text
          style={{ fontSize: scaleFont(11), textAlign }}
          className="text-zinc-400 dark:text-zinc-500"
        >
          {model.updatedLabel}
        </Text>
      ) : null}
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
  const textAlign = model.isRTL ? "right" : "left";
  const prevIcon = model.isRTL ? "chevron-forward" : "chevron-back";
  const nextIcon = model.isRTL ? "chevron-back" : "chevron-forward";

  return (
    <View
      style={{
        marginTop: responsiveSize(8, { min: 6, max: 12 }),
        padding: responsiveSize(model.isCompact ? 10 : 12, { min: 8, max: 14 }),
        gap: responsiveSize(6, { min: 4, max: 8 }),
      }}
      className="rounded-xl border border-emerald-500/20 bg-emerald-50/50 dark:border-emerald-400/20 dark:bg-emerald-950/25"
    >
      {model.display.primary ? (
        <Text
          numberOfLines={model.isCompact ? 3 : undefined}
          style={{
            fontSize: scaleFont(model.isCompact ? 13 : 14),
            lineHeight: scaleFont(model.isCompact ? 19 : 21),
            textAlign,
          }}
          className="font-medium text-zinc-900 dark:text-zinc-100"
        >
          {model.display.primary}
        </Text>
      ) : null}
      {model.display.secondary ? (
        <Text
          numberOfLines={model.isCompact ? 1 : 2}
          style={{ fontSize: scaleFont(12), textAlign }}
          className="text-emerald-800 dark:text-emerald-300"
        >
          {model.display.secondary}
        </Text>
      ) : null}
      {model.extraEntries.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
          {model.extraEntries.map((entry) => (
            <Text
              key={`${model.widgetId}-${model.item.id}-${entry.key}`}
              style={{ fontSize: scaleFont(11) }}
              className="text-zinc-500 dark:text-zinc-400"
            >
              {entry.label}
            </Text>
          ))}
        </View>
      ) : null}
      {model.total > 1 ? (
        <View className="mt-1 flex-row items-center justify-between border-t border-emerald-500/15 pt-2">
          <Pressable
            testID={`addon-prev-${model.widgetId}`}
            accessibilityRole="button"
            accessibilityLabel={model.prevLabel}
            onPress={() => model.onCycle(-1)}
            style={{ minHeight: 34, paddingHorizontal: 10 }}
            className="flex-row items-center gap-1 rounded-lg bg-white/80 dark:bg-zinc-800/80"
          >
            <Ionicons name={prevIcon} size={15} color="#059669" />
            <Text
              style={{ fontSize: scaleFont(11) }}
              className="font-semibold text-emerald-700 dark:text-emerald-300"
            >
              {model.prevLabel}
            </Text>
          </Pressable>
          <Text
            style={{ fontSize: scaleFont(11) }}
            className="font-medium text-zinc-500 dark:text-zinc-400"
          >
            {model.counterLabel}
          </Text>
          <Pressable
            testID={`addon-next-${model.widgetId}`}
            accessibilityRole="button"
            accessibilityLabel={model.nextLabel}
            onPress={() => model.onCycle(1)}
            style={{ minHeight: 34, paddingHorizontal: 10 }}
            className="flex-row items-center gap-1 rounded-lg bg-white/80 dark:bg-zinc-800/80"
          >
            <Text
              style={{ fontSize: scaleFont(11) }}
              className="font-semibold text-emerald-700 dark:text-emerald-300"
            >
              {model.nextLabel}
            </Text>
            <Ionicons name={nextIcon} size={15} color="#059669" />
          </Pressable>
        </View>
      ) : null}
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

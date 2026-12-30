import React from "react";
import { View } from "react-native";

type HomeWidgetPlaceholderProps = {
  instanceId: string;
  height: number;
  viewRef?: React.Ref<React.ComponentRef<typeof View>>;
};

export const resolveHomeWidgetPlaceholderHeight = (
  minHeight?: number,
): number => Math.max(40, minHeight ?? 120);

export const HomeWidgetPlaceholder = ({
  instanceId,
  height,
  viewRef,
}: HomeWidgetPlaceholderProps) => (
  <View
    ref={viewRef}
    testID={`home-widget-placeholder-${instanceId}`}
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    className="rounded-2xl border border-gray-100 bg-gray-50 dark:border-zinc-800 dark:bg-zinc-900"
    style={{ height }}
  />
);

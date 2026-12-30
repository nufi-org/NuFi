import React from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View } from "react-native";
import type { AddonCollectionViewModel } from "./addonSectionsTypes";

export function AddonCollectionDisplay(props: {
  model: AddonCollectionViewModel;
  scaleFont: (fontSize: number) => number;
}) {
  const { model, scaleFont } = props;
  const textAlign = model.isRTL ? "right" : "left";
  return (
    <>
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
    </>
  );
}

function renderCollectionPagerButton(props: {
  testID: string;
  label: string;
  iconName: "chevron-forward" | "chevron-back";
  iconFirst?: boolean;
  fontSize: number;
  onPress: () => void;
}) {
  const icon = (
    <Ionicons name={props.iconName} size={15} color="#059669" />
  );
  return (
    <Pressable
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      style={{ minHeight: 34, paddingHorizontal: 10 }}
      className="flex-row items-center gap-1 rounded-lg bg-white/80 dark:bg-zinc-800/80"
    >
      {props.iconFirst ? icon : null}
      <Text
        style={{ fontSize: props.fontSize }}
        className="font-semibold text-emerald-700 dark:text-emerald-300"
      >
        {props.label}
      </Text>
      {props.iconFirst ? null : icon}
    </Pressable>
  );
}

export function AddonCollectionPager(props: {
  model: AddonCollectionViewModel;
  scaleFont: (fontSize: number) => number;
}) {
  const { model, scaleFont } = props;
  if (model.total <= 1) return null;
  const prevIcon = model.isRTL ? "chevron-forward" : "chevron-back";
  const nextIcon = model.isRTL ? "chevron-back" : "chevron-forward";
  const fontSize = scaleFont(11);
  return (
    <View className="mt-1 flex-row items-center justify-between border-t border-emerald-500/15 pt-2">
      {renderCollectionPagerButton({
        testID: `addon-prev-${model.widgetId}`,
        label: model.prevLabel,
        iconName: prevIcon,
        iconFirst: true,
        fontSize,
        onPress: () => model.onCycle(-1),
      })}
      <Text
        style={{ fontSize: fontSize }}
        className="font-medium text-zinc-500 dark:text-zinc-400"
      >
        {model.counterLabel}
      </Text>
      {renderCollectionPagerButton({
        testID: `addon-next-${model.widgetId}`,
        label: model.nextLabel,
        iconName: nextIcon,
        fontSize,
        onPress: () => model.onCycle(1),
      })}
    </View>
  );
}

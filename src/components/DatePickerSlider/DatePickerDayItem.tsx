import React from "react";
import { Pressable, Text } from "react-native";
import { format, type Locale } from "date-fns";

export type DatePickerDayItemProps = {
  date: Date;
  isSelected: boolean;
  isCurrentToday: boolean;
  isRTL: boolean;
  locale: Locale;
  itemWidth: number;
  itemHeight: number;
  onPress: () => void;
};

function resolveDayItemAppearance(isSelected: boolean, isCurrentToday: boolean) {
  if (isSelected) {
    return {
      containerClass:
        "border-emerald-600 bg-emerald-600 shadow-md dark:border-emerald-500 dark:bg-emerald-500",
      weekdayClass: "text-white",
      dayClass: "text-white",
    };
  }
  if (isCurrentToday) {
    return {
      containerClass:
        "border-emerald-500/60 bg-emerald-100 dark:border-emerald-400/60 dark:bg-emerald-900/60",
      weekdayClass: "text-emerald-700 dark:text-emerald-300",
      dayClass: "text-emerald-800 dark:text-emerald-200",
    };
  }
  return {
    containerClass:
      "border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900",
    weekdayClass: "text-gray-500 dark:text-gray-400",
    dayClass: "text-gray-900 dark:text-white",
  };
}

const DatePickerDayItemComponent = ({
  date,
  isSelected,
  isCurrentToday,
  isRTL,
  locale,
  itemWidth,
  itemHeight,
  onPress,
}: DatePickerDayItemProps) => {
  const appearance = resolveDayItemAppearance(isSelected, isCurrentToday);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={format(date, "PPPP", { locale })}
      accessibilityState={{ selected: isSelected }}
      onPress={onPress}
      style={{
        direction: isRTL ? "rtl" : "ltr",
        height: itemHeight,
        width: itemWidth,
        transform: [{ translateY: isSelected ? -4 : 0 }],
        zIndex: isSelected ? 10 : 1,
      }}
      className={`items-center justify-center rounded-2xl border ${appearance.containerClass}`}
    >
      <Text className={`text-[11px] font-semibold ${appearance.weekdayClass}`}>
        {format(date, "EEE", { locale })}
      </Text>
      <Text
        style={{ fontVariant: ["tabular-nums"] }}
        className={`mt-0.5 text-base font-extrabold ${appearance.dayClass}`}
      >
        {format(date, "dd")}
      </Text>
    </Pressable>
  );
};

const areDatePickerDayItemPropsEqual = (
  prev: DatePickerDayItemProps,
  next: DatePickerDayItemProps,
): boolean =>
  prev.date.getTime() === next.date.getTime() &&
  prev.isSelected === next.isSelected &&
  prev.isCurrentToday === next.isCurrentToday &&
  prev.isRTL === next.isRTL &&
  prev.locale === next.locale &&
  prev.itemWidth === next.itemWidth &&
  prev.itemHeight === next.itemHeight;

export const DatePickerDayItem = React.memo(
  DatePickerDayItemComponent,
  areDatePickerDayItemPropsEqual,
);

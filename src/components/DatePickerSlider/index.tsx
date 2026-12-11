import { getDateLocale } from "@/src/i18n/dateLocale";
import {
  addDays,
  eachDayOfInterval,
  format,
  isSameDay,
  startOfDay,
  subDays,
} from "date-fns";
import { useRef, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { DatePickerSliderProps } from "./types";

const DatePickerSlider = ({
  daysAgo = 14,
  onDateChange,
}: DatePickerSliderProps) => {
  const { i18n } = useTranslation();
  const flatListRef = useRef<FlatList>(null);
  const today = startOfDay(new Date());

  const [selectedDate, setSelectedDate] = useState<Date>(today);

  const dates = eachDayOfInterval({
    start: subDays(today, daysAgo),
    end: addDays(today, 3),
  });

  const handleSelectDate = (date: Date) => {
    setSelectedDate(date);
    onDateChange?.(date);
  };

  return (
    <View className="w-full">
      <FlatList
        ref={flatListRef}
        data={dates}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{
          gap: 8,
          paddingHorizontal: 4,
          paddingVertical: 4,
        }}
        keyExtractor={(item) => item.toISOString()}
        initialScrollIndex={Math.max(0, daysAgo - 2)}
        getItemLayout={(_, index) => ({
          length: 64,
          offset: 72 * index,
          index,
        })}
        renderItem={({ item }) => {
          const isSelected = isSameDay(item, selectedDate);
          const isCurrentToday = isSameDay(item, today);

          return (
            <Pressable
              onPress={() => handleSelectDate(item)}
              className={`h-16 w-14 items-center justify-center rounded-2xl border transition-all ${
                isSelected
                  ? "border-emerald-600 bg-emerald-600 shadow-sm dark:border-emerald-500 dark:bg-emerald-500"
                  : isCurrentToday
                    ? "border-emerald-500/50 bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-950/40"
                    : "border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-850"
              }`}
            >
              <Text
                className={`text-[11px] font-semibold ${
                  isSelected
                    ? "text-white"
                    : isCurrentToday
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-gray-500 dark:text-gray-400"
                }`}
              >
                {format(item, "EEE", {
                  locale: getDateLocale(i18n.language),
                })}
              </Text>
              <Text
                className={`mt-0.5 text-base font-extrabold ${
                  isSelected
                    ? "text-white"
                    : isCurrentToday
                      ? "text-emerald-800 dark:text-emerald-300"
                      : "text-gray-900 dark:text-white"
                }`}
              >
                {format(item, "dd")}
              </Text>
            </Pressable>
          );
        }}
      />
    </View>
  );
};

export default DatePickerSlider;

import { ConsumedAtChip } from "@/src/components/ConsumedAtChip";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import { translateText } from "@/src/i18n";
import useAddWater from "@/src/query/hooks/useAddWater";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

const clamp = (value: number, lowerBound = 0, upperBound = 1) =>
  Math.min(Math.max(lowerBound, value), upperBound);

const MAX_ML = 250;

const AddWaterWeb = () => {
  const { t } = useTranslation();
  const { date: routeDateParam } = useLocalSearchParams<{
    date?: string | string[];
  }>();
  const routeDate = Array.isArray(routeDateParam)
    ? routeDateParam[0]
    : routeDateParam;

  const { mutate } = useAddWater();
  const { initializeForDay, getSubmitPayload, resetToNow } =
    useEntryTimestamp();
  const [glassRatio, setGlassRatio] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const glassRef = useRef<ComponentRef<typeof View> | null>(null);

  useEffect(() => {
    initializeForDay(routeDate);
    return () => {
      resetToNow();
    };
  }, [initializeForDay, resetToNow, routeDate]);

  const updateRatioFromClientY = (clientY: number) => {
    const node = glassRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.getBoundingClientRect !== "function") return;
    const rect = node.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = clamp(1 - (clientY - rect.top) / rect.height);
    setGlassRatio(ratio);
  };

  const amountMl = Math.round(glassRatio * MAX_ML);
  const fillPercent = Math.round(glassRatio * 100);

  return (
    <View className="flex-1 bg-white p-4 dark:bg-black">
      <View className="z-20 flex-row items-center justify-between gap-2 pb-2">
        <Text className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          {t("consumedAt.chipLabel")}
        </Text>
        <ConsumedAtChip testID="add-water-consumed-at-chip" />
      </View>

      <View className="flex-1 items-center justify-center pb-28">
        <View
          ref={glassRef}
          onStartShouldSetResponder={() => true}
          onResponderGrant={(event) => {
            setIsDragging(true);
            const nativeEvent = event.nativeEvent as unknown as {
              pageY?: number;
              clientY?: number;
            };
            updateRatioFromClientY(
              nativeEvent.clientY ?? nativeEvent.pageY ?? 0,
            );
          }}
          onResponderMove={(event) => {
            if (!isDragging) return;
            const nativeEvent = event.nativeEvent as unknown as {
              pageY?: number;
              clientY?: number;
            };
            updateRatioFromClientY(
              nativeEvent.clientY ?? nativeEvent.pageY ?? 0,
            );
          }}
          onResponderRelease={() => {
            setIsDragging(false);
          }}
          style={{ userSelect: "none", cursor: "ns-resize" } as never}
          className="relative h-80 w-56 overflow-hidden rounded-b-[44px] rounded-t-2xl border-4 border-sky-400 bg-sky-50 dark:border-sky-500 dark:bg-zinc-900"
        >
          <View
            style={{ height: `${fillPercent}%` }}
            className="absolute inset-x-0 bottom-0 bg-sky-400/80 dark:bg-sky-500/80"
          />
          <View className="flex-1 items-center justify-center">
            <Text className="text-3xl font-bold text-slate-900 dark:text-white">
              {amountMl}
              {translateText(" ml")}
            </Text>
          </View>
        </View>
        <View className="mt-4 flex-row gap-2">
          {[0.25, 0.5, 0.75, 1].map((preset) => (
            <Pressable
              key={preset}
              testID={`add-water-preset-${Math.round(preset * MAX_ML)}`}
              accessibilityRole="button"
              onPress={() => setGlassRatio(preset)}
              className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-1.5 dark:border-sky-700 dark:bg-zinc-800"
            >
              <Text className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                {Math.round(preset * MAX_ML)}
                {translateText(" ml")}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View className="absolute inset-x-0 bottom-0 z-10 flex-row items-center justify-center gap-4 pb-4">
        <Pressable
          testID="add-water-submit-btn"
          accessibilityRole="button"
          onPress={() => {
            if (amountMl > 0) {
              const payload = getSubmitPayload();
              mutate({
                amount: amountMl,
                date: payload.date,
                consumedAt: payload.consumedAt,
                timezone: payload.timezone,
                utcOffsetMinutes: payload.utcOffsetMinutes,
              });
            }
            resetToNow();
            router.back();
          }}
          className="z-30 h-20 w-36 flex-col items-center justify-center rounded-2xl border-2 border-white bg-lime-500 active:bg-lime-400 dark:border-black"
        >
          <Text className="text-center text-xl font-semibold text-white">
            {amountMl}
            {translateText(" ml")}
          </Text>
          <Text className="text-center text-sm font-semibold text-white">
            {translateText("Add ")}
          </Text>
        </Pressable>
        <Pressable
          testID="add-water-full-btn"
          accessibilityRole="button"
          onPress={() => setGlassRatio(1)}
          className="h-20 w-24 flex-col items-center justify-center rounded-2xl border-2 border-white bg-lime-500 active:bg-lime-400 dark:border-black"
        >
          <Text className="text-center text-xl font-semibold text-white">
            {translateText("Full ")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

export default AddWaterWeb;

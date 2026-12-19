import { useCallback, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import useDailyTips from "@/src/query/hooks/useDailyTips";
import Storage from "@/src/storage";
import type { PersonalizedDailyTip } from "@/src/utils/dailyTips";
import { useProportionalScale } from "@/src/utils/scaling";

const readDoneMap = (): Record<string, string[]> => {
  try {
    const raw = Storage.getItem("DAILY_TIPS_DONE");
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, string[]>)
      : {};
  } catch {
    return {};
  }
};

const readDoneIds = (date: string): string[] => {
  const list = readDoneMap()[date];
  return Array.isArray(list)
    ? list.filter((entry): entry is string => typeof entry === "string")
    : [];
};

const writeDoneIds = (date: string, ids: string[]): void => {
  try {
    const next = { ...readDoneMap(), [date]: ids };
    Storage.setItem("DAILY_TIPS_DONE", JSON.stringify(next));
  } catch {
    // Ignore storage write errors on restricted preview contexts
  }
};

interface DailyTipsCardProps {
  effectiveDate: string;
  tips: PersonalizedDailyTip[];
}

const DailyTipsCard = ({ effectiveDate, tips }: DailyTipsCardProps) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { responsiveSize } = useProportionalScale();

  const [activeIndex, setActiveIndex] = useState(0);
  const [showStudy, setShowStudy] = useState(false);
  const [doneIds, setDoneIds] = useState<string[]>(() =>
    readDoneIds(effectiveDate),
  );

  const safeIndex = useMemo(() => {
    if (tips.length === 0) return 0;
    return Math.min(activeIndex, tips.length - 1);
  }, [activeIndex, tips.length]);

  const currentTip = tips[safeIndex];
  const allDone =
    tips.length > 0 && tips.every((tip) => doneIds.includes(tip.id));
  const isCurrentDone = currentTip ? doneIds.includes(currentTip.id) : false;

  const handleToggleDone = useCallback(() => {
    if (!currentTip) return;
    const alreadyDone = doneIds.includes(currentTip.id);
    const nextDone = alreadyDone
      ? doneIds.filter((id) => id !== currentTip.id)
      : [...doneIds, currentTip.id];
    setDoneIds(nextDone);
    writeDoneIds(effectiveDate, nextDone);

    if (!alreadyDone && tips.length > 1) {
      const nextUndoneIdx = tips.findIndex(
        (tip, idx) => idx !== safeIndex && !nextDone.includes(tip.id),
      );
      if (nextUndoneIdx >= 0) {
        setActiveIndex(nextUndoneIdx);
        setShowStudy(false);
      }
    }
  }, [currentTip, doneIds, effectiveDate, safeIndex, tips]);

  const handleResetDone = useCallback(() => {
    setDoneIds([]);
    writeDoneIds(effectiveDate, []);
    setActiveIndex(0);
    setShowStudy(false);
  }, [effectiveDate]);

  const handlePrev = useCallback(() => {
    if (tips.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + tips.length) % tips.length);
    setShowStudy(false);
  }, [tips.length]);

  const handleNext = useCallback(() => {
    if (tips.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % tips.length);
    setShowStudy(false);
  }, [tips.length]);

  const cardPadding = responsiveSize(16, { min: 14, max: 20 });
  const titleFontSize = responsiveSize(16, { min: 15, max: 18 });
  const bodyFontSize = responsiveSize(14, { min: 13, max: 15 });
  const metaFontSize = responsiveSize(12, { min: 11, max: 13 });
  const iconMutedColor = isDark ? "#a1a1aa" : "#64748b";
  const accentColor = isDark ? "#34d399" : "#059669";

  const prevIconName = isRTL ? "chevron-forward" : "chevron-back";
  const nextIconName = isRTL ? "chevron-back" : "chevron-forward";

  if (!currentTip) {
    return null;
  }

  if (allDone) {
    return (
      <View
        testID="daily-tips-card"
        style={{ padding: cardPadding, gap: 10 }}
        className="rounded-2xl border border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/50 dark:bg-emerald-950/30"
      >
        <View className="flex-row items-center gap-2">
          <Ionicons name="checkmark-circle" size={20} color={accentColor} />
          <Text
            style={{ fontSize: titleFontSize }}
            className="flex-1 font-bold text-gray-900 dark:text-white"
          >
            {t("dailyTips.allDoneTitle")}
          </Text>
        </View>
        <Text
          style={{ fontSize: bodyFontSize }}
          className="leading-5 text-gray-600 dark:text-zinc-300"
        >
          {t("dailyTips.allDoneBody")}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={handleResetDone}
          style={{ minHeight: 44 }}
          className="self-start flex-row items-center justify-center rounded-xl border border-emerald-300 px-4 py-2 active:opacity-75 dark:border-emerald-800"
        >
          <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            {t("dailyTips.resetDone")}
          </Text>
        </Pressable>
      </View>
    );
  }

  const tr = (key: string, params?: Record<string, string | number>) =>
    (
      t as unknown as (
        k: string,
        opts?: Record<string, string | number>,
      ) => string
    )(key, params);

  const categoryText = tr(`dailyTips.categories.${currentTip.category}`);
  const actionText = tr(
    currentTip.actionTagRef.key,
    currentTip.actionTagRef.params,
  );
  const metaLine = `${categoryText} · ${actionText}`;
  const counterText = `${safeIndex + 1} / ${tips.length}`;
  const titleText = tr(currentTip.titleRef.key, currentTip.titleRef.params);
  const bodyText = tr(currentTip.bodyRef.key, currentTip.bodyRef.params);
  const whyText = tr(currentTip.whyRef.key, currentTip.whyRef.params);
  const whyLine = `${t("dailyTips.whyPrefix")}: ${whyText}`;
  const sourceLine = `${t("dailyTips.sourcePrefix")}: ${currentTip.sourceLabel} (${currentTip.sourceYear})`;
  const studyDetailText = tr(
    currentTip.studySummaryRef.key,
    currentTip.studySummaryRef.params,
  );
  const studyToggleLabel = showStudy
    ? t("dailyTips.hideStudyDetails")
    : t("dailyTips.studyDetails");
  const doneButtonLabel = isCurrentDone
    ? t("dailyTips.completed")
    : t("dailyTips.markDone");

  return (
    <View
      testID="daily-tips-card"
      style={{ padding: cardPadding, gap: 12 }}
      className="rounded-2xl border border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
    >
      {/* Top unboxed metadata row */}
      <View className="flex-row items-center justify-between gap-3">
        <Text
          numberOfLines={1}
          style={{ fontSize: metaFontSize }}
          className="flex-1 font-medium text-emerald-700 dark:text-emerald-400"
        >
          {metaLine}
        </Text>
        <Text
          style={{ fontSize: metaFontSize, fontVariant: ["tabular-nums"] }}
          className="font-medium text-gray-500 dark:text-zinc-400"
        >
          {counterText}
        </Text>
      </View>

      {/* Title & practical body */}
      <View className="gap-1.5">
        <Text
          style={{ fontSize: titleFontSize }}
          className="font-bold leading-6 text-gray-900 dark:text-white"
        >
          {titleText}
        </Text>
        <Text
          style={{ fontSize: bodyFontSize }}
          className="leading-5 text-gray-700 dark:text-zinc-300"
        >
          {bodyText}
        </Text>
      </View>

      {/* Context trigger & scientific source (unboxed text) */}
      <View className="gap-1 border-t border-gray-100 pt-2.5 dark:border-zinc-800">
        <Text
          style={{ fontSize: metaFontSize }}
          className="text-gray-500 dark:text-zinc-400"
        >
          {whyLine}
        </Text>
        <Text
          style={{ fontSize: metaFontSize }}
          className="font-medium text-gray-600 dark:text-zinc-300"
        >
          {sourceLine}
        </Text>

        {showStudy ? (
          <Text
            testID="daily-tips-study-detail"
            style={{ fontSize: metaFontSize }}
            className="pt-1 leading-5 text-gray-600 dark:text-zinc-300"
          >
            {studyDetailText}
          </Text>
        ) : null}
      </View>

      {/* Action & deck navigation row (44px+ touch targets) */}
      <View className="flex-row items-center justify-between gap-2 pt-0.5">
        <View className="flex-row items-center gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ checked: isCurrentDone }}
            onPress={handleToggleDone}
            testID="daily-tips-mark-done"
            style={{ minHeight: 44 }}
            className={
              isCurrentDone
                ? "flex-row items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 active:opacity-80"
                : "flex-row items-center justify-center gap-1.5 rounded-xl bg-emerald-50 px-4 active:opacity-80 dark:bg-emerald-950/60"
            }
          >
            <Ionicons
              name={isCurrentDone ? "checkmark-circle" : "checkmark-outline"}
              size={17}
              color={isCurrentDone ? "#ffffff" : accentColor}
            />
            <Text
              className={
                isCurrentDone
                  ? "text-xs font-semibold text-white"
                  : "text-xs font-semibold text-emerald-700 dark:text-emerald-300"
              }
            >
              {doneButtonLabel}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showStudy }}
            onPress={() => setShowStudy((prev) => !prev)}
            testID="daily-tips-toggle-study"
            style={{ minHeight: 44 }}
            className="flex-row items-center justify-center gap-1 px-2.5 active:opacity-70"
          >
            <Ionicons name="book-outline" size={15} color={iconMutedColor} />
            <Text className="text-xs font-medium text-gray-600 dark:text-zinc-400">
              {studyToggleLabel}
            </Text>
          </Pressable>
        </View>

        {tips.length > 1 ? (
          <View className="flex-row items-center gap-1">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("dailyTips.prevTip")}
              onPress={handlePrev}
              testID="daily-tips-prev"
              style={{ minWidth: 44, minHeight: 44 }}
              className="items-center justify-center rounded-xl active:bg-gray-100 dark:active:bg-zinc-800"
            >
              <Ionicons name={prevIconName} size={18} color={iconMutedColor} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("dailyTips.nextTip")}
              onPress={handleNext}
              testID="daily-tips-next"
              style={{ minWidth: 44, minHeight: 44 }}
              className="items-center justify-center rounded-xl active:bg-gray-100 dark:active:bg-zinc-800"
            >
              <Ionicons name={nextIconName} size={18} color={iconMutedColor} />
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
};

interface DailyTipsProps {
  date?: string;
}

const DailyTips = ({ date }: DailyTipsProps) => {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const { tips, effectiveDate, isLoading } = useDailyTips(date);
  const cardPadding = responsiveSize(16, { min: 14, max: 20 });

  if (isLoading && tips.length === 0) {
    return (
      <View
        style={{ padding: cardPadding }}
        className="rounded-2xl border border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
      >
        <Text className="text-sm text-gray-500 dark:text-zinc-400">
          {t("dailyTips.loading")}
        </Text>
      </View>
    );
  }

  return (
    <DailyTipsCard
      key={effectiveDate}
      effectiveDate={effectiveDate}
      tips={tips}
    />
  );
};

export default DailyTips;

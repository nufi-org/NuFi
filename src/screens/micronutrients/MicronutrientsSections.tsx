import React, { useRef, type ComponentRef } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  View,
  type ScrollViewInstance,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  FocusHighlight,
  FocusHighlightProvider,
} from "@/src/components/FocusHighlight";
import MicronutrientAnalysisCard from "./components/MicronutrientAnalysisCard";
import type {
  MicronutrientsBannersModel,
  MicronutrientsCompletenessModel,
  MicronutrientsDriversModel,
  MicronutrientsHeaderModel,
  MicronutrientsInteractionsModel,
  MicronutrientsItemsModel,
  MicronutrientsSummaryModel,
} from "./micronutrientsModel";

export const MicronutrientsScrollShell = ({
  focusTargetId,
  focusNonce,
  children,
}: {
  focusTargetId: string | null;
  focusNonce: string | null;
  children: React.ReactNode;
}) => {
  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const contentRef = useRef<ComponentRef<typeof View> | null>(null);

  return (
    <ScrollView
      ref={scrollViewRef}
      testID="micronutrients-hub-scroll"
      className="flex-1 bg-gray-50 dark:bg-black"
      contentContainerClassName="pb-12 pt-3 px-4"
    >
      <FocusHighlightProvider
        scrollViewRef={scrollViewRef}
        contentRef={contentRef}
        targetId={focusTargetId}
        targetNonce={focusNonce}
      >
        <View
          ref={contentRef}
          collapsable={false}
          className="mx-auto w-full max-w-4xl gap-3.5"
        >
          {children}
        </View>
      </FocusHighlightProvider>
    </ScrollView>
  );
};

export const MicronutrientsHeaderCard = ({
  model,
}: {
  model: MicronutrientsHeaderModel;
}) => (
  <View className="gap-3 rounded-2xl border border-teal-200 bg-white p-4 dark:border-teal-900/50 dark:bg-zinc-900">
    <View className="flex-row items-start justify-between gap-2">
      <View className="min-w-0 flex-1 gap-1">
        <Text className="text-xl font-black text-gray-900 dark:text-white">
          {model.title}
        </Text>
        <Text className="text-xs leading-4 text-gray-600 dark:text-gray-300">
          {model.subtitle}
        </Text>
      </View>

      <View className="shrink-0 items-end gap-1 rounded-xl bg-teal-50 px-2.5 py-1.5 dark:bg-teal-950/50">
        <Text className="text-[10px] font-bold text-teal-800 dark:text-teal-300">
          {model.tierBadge}
        </Text>
        <Text className="text-[11px] font-extrabold tabular-nums text-teal-950 dark:text-teal-100">
          {model.hydrationPill}
        </Text>
      </View>
    </View>

    <View className="flex-row items-center justify-between gap-2 rounded-xl border border-gray-200 bg-gray-50 px-2.5 py-2 dark:border-zinc-800 dark:bg-zinc-950">
      <Pressable
        testID="micro-date-prev"
        accessibilityRole="button"
        accessibilityLabel={model.prevLabel}
        onPress={model.onPrevDay}
        className="h-8 w-8 items-center justify-center rounded-lg bg-white active:opacity-75 dark:bg-zinc-900"
      >
        <Ionicons
          name={model.prevChevron}
          size={model.chevronSize}
          color={model.chevronColor}
        />
      </Pressable>

      <View className="min-w-0 flex-1 flex-row items-center justify-center gap-2">
        <Ionicons name="calendar-outline" size={15} color={model.calendarColor} />
        <Text
          numberOfLines={2}
          className="min-w-0 shrink text-center text-sm font-extrabold text-gray-900 dark:text-white"
          style={{ flexShrink: 1 }}
        >
          {model.formattedDateLabel}
        </Text>
        {!model.isToday ? (
          <Pressable
            testID="micro-date-today"
            accessibilityRole="button"
            onPress={model.onJumpToday}
            className="shrink-0 rounded-md bg-teal-600/15 px-2 py-0.5"
          >
            <Text className="text-[10px] font-extrabold text-teal-800 dark:text-teal-300">
              {model.todayChipLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <Pressable
        testID="micro-date-next"
        accessibilityRole="button"
        accessibilityLabel={model.nextLabel}
        onPress={model.onNextDay}
        className="h-8 w-8 items-center justify-center rounded-lg bg-white active:opacity-75 dark:bg-zinc-900"
      >
        <Ionicons
          name={model.nextChevron}
          size={model.chevronSize}
          color={model.chevronColor}
        />
      </Pressable>
    </View>
  </View>
);

export const MicronutrientsBanners = ({
  model,
}: {
  model: MicronutrientsBannersModel;
}) => (
  <>
    {model.showUnloggedDay ? (
      <View
        testID="micro-unlogged-day-banner"
        className="flex-row items-start gap-2.5 rounded-2xl border border-slate-300 bg-slate-50 p-3.5 dark:border-zinc-700 dark:bg-zinc-900"
      >
        <Ionicons
          name="information-circle-outline"
          size={20}
          color={model.unloggedIconColor}
        />
        <View className="flex-1 gap-1">
          <Text className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
            {model.unloggedTitle}
          </Text>
          <Text className="text-xs leading-5 text-slate-700 dark:text-slate-300">
            {model.unloggedBody}
          </Text>
        </View>
      </View>
    ) : null}

    {model.showUnderloggedDay ? (
      <View
        testID="micro-underlogged-day-banner"
        className="gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 dark:border-amber-800/70 dark:bg-amber-950/40"
      >
        <View className="flex-row items-start gap-2.5">
          <Ionicons
            name="warning-outline"
            size={20}
            color={model.underloggedIconColor}
          />
          <View className="flex-1 gap-1">
            <Text className="text-xs font-extrabold text-amber-950 dark:text-amber-200">
              {model.underloggedTitle}
            </Text>
            <Text className="text-xs leading-5 text-amber-900 dark:text-amber-100/90">
              {model.underloggedBody}
            </Text>
          </View>
        </View>
        <Pressable
          testID="micro-underlogged-review-cta"
          accessibilityRole="button"
          onPress={model.onReviewUnderlogged}
          className="flex-row items-center justify-center gap-1.5 self-start rounded-xl bg-amber-600 px-3 py-1.5 active:opacity-85 dark:bg-amber-500"
        >
          <Ionicons name="create-outline" size={14} color="#FFFFFF" />
          <Text className="text-xs font-bold text-white">
            {model.underloggedActionCta}
          </Text>
        </Pressable>
      </View>
    ) : null}

    {model.showMedicalReview ? (
      <View
        testID="micro-medical-review-banner"
        className="flex-row items-start gap-2.5 rounded-2xl border border-rose-300 bg-rose-50 p-3.5 dark:border-rose-900/60 dark:bg-rose-950/40"
      >
        <Ionicons name="medkit-outline" size={20} color="#E11D48" />
        <View className="flex-1 gap-1">
          <Text className="text-xs font-extrabold text-rose-900 dark:text-rose-200">
            {model.medicalTitle}
          </Text>
          <Text className="text-xs leading-5 text-rose-800 dark:text-rose-300">
            {model.medicalBody}
          </Text>
        </View>
      </View>
    ) : null}
  </>
);

export const MicronutrientsDriversCard = ({
  model,
}: {
  model: MicronutrientsDriversModel;
}) => (
  <FocusHighlight id="drivers">
    <View className="gap-2.5 rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
          <Ionicons name="pulse-outline" size={16} color="#0F766E" />
          <Text
            className="min-w-0 shrink text-xs font-extrabold text-gray-900 dark:text-white"
            style={{ flexShrink: 1 }}
          >
            {model.title}
          </Text>
        </View>
        <Pressable
          testID="micro-edit-profile-cta"
          accessibilityRole="button"
          onPress={model.onEditInputs}
          className="shrink-0 rounded-lg bg-gray-100 px-2.5 py-1 active:opacity-80 dark:bg-zinc-800"
        >
          <Text className="text-[11px] font-bold text-gray-700 dark:text-gray-200">
            {model.editInputsCta}
          </Text>
        </Pressable>
      </View>

      <Text className="text-xs leading-5 text-gray-600 dark:text-gray-300">
        {model.dayContextLine}
      </Text>

      <View className="flex-row flex-wrap gap-1.5">
        {model.driverLabels.map((driver) => (
          <View
            key={driver.key}
            className="max-w-full rounded-lg border border-teal-200 bg-teal-50/70 px-2 py-1 dark:border-teal-900/50 dark:bg-teal-950/40"
          >
            <Text
              className="text-[11px] font-semibold text-teal-900 dark:text-teal-200"
              style={{ minWidth: 0, flexShrink: 1 }}
            >
              {driver.text}
            </Text>
          </View>
        ))}
      </View>
    </View>
  </FocusHighlight>
);

export const MicronutrientsCompletenessCard = ({
  model,
}: {
  model: MicronutrientsCompletenessModel;
}) => (
  <FocusHighlight id="completeness">
    <View
      testID="micro-completeness-card"
      className="gap-2.5 rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text
          className="min-w-0 shrink text-xs font-extrabold text-gray-900 dark:text-white"
          style={{ flexShrink: 1 }}
        >
          {model.title}
        </Text>
        <Text className="shrink-0 text-xs font-black tabular-nums text-teal-700 dark:text-teal-300">
          {model.scoreLabel}
        </Text>
      </View>

      <View className="h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-zinc-800">
        <View
          style={{ width: `${model.scorePct}%` }}
          className="h-full rounded-full bg-teal-600"
        />
      </View>

      <Text className="text-[11px] font-medium leading-4 text-gray-600 dark:text-gray-300">
        {model.windowSummary}
      </Text>

      {model.supplementOnlyNote ? (
        <Text
          testID="micro-supplement-only-days-note"
          className="text-[11px] leading-4 text-teal-700 dark:text-teal-300"
        >
          {model.supplementOnlyNote}
        </Text>
      ) : null}

      {model.partialLoggingNote ? (
        <Text className="text-[11px] leading-4 text-amber-700 dark:text-amber-300">
          {model.partialLoggingNote}
        </Text>
      ) : null}

      {model.underloggedWindowNote ? (
        <Text
          testID="micro-window-underlogged-note"
          className="text-[11px] font-semibold leading-4 text-amber-800 dark:text-amber-300"
        >
          {model.underloggedWindowNote}
        </Text>
      ) : null}

      {model.missingInputs.length > 0 ? (
        <View className="gap-1 rounded-xl bg-amber-50/70 p-2.5 dark:bg-amber-950/30">
          {model.missingInputs.map((entry) => (
            <Text
              key={entry.key}
              className="text-[11px] leading-4 text-amber-900 dark:text-amber-200"
            >
              {entry.text}
            </Text>
          ))}
        </View>
      ) : null}

      {model.activityFallback ? (
        <Pressable
          testID="micro-activity-fallback-notice"
          accessibilityRole="button"
          onPress={model.activityFallback.onPress}
          className="flex-row items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/90 p-2.5 active:opacity-80 dark:border-teal-900/50 dark:bg-teal-950/40"
        >
          <View className="min-w-0 flex-1 gap-0.5">
            <Text className="text-xs font-extrabold text-teal-950 dark:text-teal-100">
              {model.activityFallback.title}
            </Text>
            <Text className="text-[11px] font-medium leading-4 text-teal-800 dark:text-teal-300">
              {model.activityFallback.body}
            </Text>
          </View>
          <Ionicons
            name="settings-outline"
            size={16}
            color="#0F766E"
            style={{ flexShrink: 0 }}
          />
        </Pressable>
      ) : null}
    </View>
  </FocusHighlight>
);

export const MicronutrientsSummaryStrip = ({
  model,
}: {
  model: MicronutrientsSummaryModel;
}) => {
  if (!model.visible) return null;
  return (
    <FocusHighlight id="status_summary" borderRadius={12}>
      <View className="flex-row gap-2">
        {model.tiles.map((tile) => (
          <Pressable
            key={tile.id}
            accessibilityRole="button"
            onPress={tile.onPress}
            className={`min-w-0 flex-1 items-center rounded-xl border px-1.5 py-2 ${tile.cardClass}`}
            style={{ minWidth: 0 }}
          >
            <Text className={`max-w-full text-base font-black tabular-nums ${tile.countClass}`}>
              {tile.count}
            </Text>
            <Text
              className={`max-w-full text-center text-[10px] font-bold ${tile.labelClass}`}
              style={{ flexShrink: 1 }}
            >
              {tile.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </FocusHighlight>
  );
};

export const MicronutrientsInteractionsCard = ({
  model,
}: {
  model: MicronutrientsInteractionsModel;
}) => {
  if (!model.visible) return null;
  return (
    <FocusHighlight id="interactions">
      <View
        testID="micro-interactions-card"
        className="gap-2 rounded-2xl border border-sky-200 bg-white p-3.5 dark:border-sky-900/50 dark:bg-zinc-900"
      >
        <View className="flex-row items-center gap-1.5">
          <Ionicons name="git-compare-outline" size={16} color="#0284C7" />
          <Text className="text-xs font-extrabold text-gray-900 dark:text-white">
            {model.title}
          </Text>
        </View>
        {model.items.map((alert) => (
          <View key={alert.id} className={`gap-0.5 rounded-xl p-2.5 ${alert.containerClass}`}>
            <Text className={`text-xs font-bold ${alert.titleClass}`}>
              {alert.title}
            </Text>
            <Text className="text-[11px] leading-4 text-gray-700 dark:text-gray-300">
              {alert.body}
            </Text>
          </View>
        ))}
      </View>
    </FocusHighlight>
  );
};

export const MicronutrientsItemsSection = ({
  model,
}: {
  model: MicronutrientsItemsModel;
}) => (
  <FocusHighlight id="items" className="gap-3.5">
    <View className="gap-2">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2 py-0.5"
      >
        {model.focusChips.map((chip) => (
          <Pressable
            key={chip.key}
            testID={`micro-filter-${chip.key}`}
            accessibilityRole="button"
            accessibilityState={{ selected: chip.active }}
            onPress={() => model.onSelectFocus(chip.key)}
            className={`rounded-xl border px-3 py-1.5 ${
              chip.active
                ? "border-teal-600 bg-teal-600 dark:border-teal-500 dark:bg-teal-500"
                : "border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
            }`}
          >
            <Text
              className={`text-xs font-bold ${
                chip.active ? "text-white" : "text-gray-700 dark:text-gray-300"
              }`}
            >
              {chip.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <View className="flex-row flex-wrap gap-2">
        {model.kindChips.map((chip) => (
          <Pressable
            key={chip.key}
            testID={`micro-kind-filter-${chip.key}`}
            accessibilityRole="button"
            accessibilityState={{ selected: chip.active }}
            onPress={() => model.onSelectKind(chip.key)}
            className={`rounded-xl border px-3 py-1.5 ${
              chip.active
                ? "border-emerald-600 bg-emerald-600 dark:border-emerald-500 dark:bg-emerald-500"
                : "border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
            }`}
          >
            <Text
              className={`text-xs font-bold ${
                chip.active ? "text-white" : "text-gray-700 dark:text-gray-300"
              }`}
            >
              {chip.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>

    {model.items.length > 0 ? (
      <View className="gap-2.5">
        {model.items.map((item) => (
          <MicronutrientAnalysisCard key={item.id} item={item} />
        ))}
      </View>
    ) : (
      <View className="items-center gap-1 rounded-2xl border border-gray-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <Ionicons name="checkmark-done-circle" size={26} color="#059669" />
        <Text className="text-sm font-bold text-gray-900 dark:text-white">
          {model.emptyTitle}
        </Text>
        <Text className="text-center text-xs text-gray-500 dark:text-gray-400">
          {model.emptyBody}
        </Text>
      </View>
    )}
  </FocusHighlight>
);

export const MicronutrientsClinicalNotice = ({ notice }: { notice: string }) => (
  <View className="rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
    <Text className="text-[11px] leading-4 text-gray-600 dark:text-gray-400">
      {notice}
    </Text>
  </View>
);

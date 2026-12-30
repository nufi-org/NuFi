import { useCallback, useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import CustomizableScreenLayout from "@/src/components/CustomizableScreenLayout";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  HomeWidgetRenderer,
  type HomeDailyTargetsSummary,
} from "../HomeWidgetRenderer";
import { resolveHomeWidgetPlaceholderHeight } from "../HomeWidgetPlaceholder";
import { DeferredWidgetPlaceholder } from "./DeferredWidgetPlaceholder";

type HomeWidgetsListProps = {
  layout: LayoutItem[];
  widgets: CustomizableWidget[];
  startDate: string;
  endDate: string;
  dailyTargets: HomeDailyTargetsSummary;
  iconColor: string;
  chevronName: "chevron-back" | "chevron-forward";
  onDateChange: (date: Date) => void;
  onHideAddon: (instanceId: string) => void;
  deferBelowFold?: boolean;
};

const INITIAL_VISIBLE_WIDGET_COUNT = 6;
const EAGER_WIDGET_IDS = new Set(["water_tracker.overview"]);

type DeferredWidgetState = {
  initialWidgetIds: Set<string>;
  mountedDeferredIds: Set<string>;
  deferredObserveReady: boolean;
  handleDeferredWidgetVisible: (instanceId: string) => void;
};

const useDeferredWidgetState = (
  visibleItems: LayoutItem[],
  deferBelowFold: boolean,
): DeferredWidgetState => {
  const initialWidgetIds = useMemo(
    () =>
      new Set(
        visibleItems
          .filter(
            (item, index) =>
              index < INITIAL_VISIBLE_WIDGET_COUNT ||
              EAGER_WIDGET_IDS.has(item.widgetId),
          )
          .map((item) => item.instanceId),
      ),
    [visibleItems],
  );
  const [mountedDeferredIds, setMountedDeferredIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [deferredObserveReady, setDeferredObserveReady] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "web" || !deferBelowFold) return;
    let timerId: ReturnType<typeof setTimeout> | undefined;
    const frameId = requestAnimationFrame(() => {
      timerId = setTimeout(() => setDeferredObserveReady(true), 0);
    });
    return () => {
      cancelAnimationFrame(frameId);
      if (timerId !== undefined) clearTimeout(timerId);
    };
  }, [deferBelowFold]);

  const handleDeferredWidgetVisible = useCallback((instanceId: string) => {
    setMountedDeferredIds((previous) => {
      if (previous.has(instanceId)) return previous;
      const next = new Set(previous);
      next.add(instanceId);
      return next;
    });
  }, []);

  return {
    initialWidgetIds,
    mountedDeferredIds,
    deferredObserveReady,
    handleDeferredWidgetVisible,
  };
};

const shouldDeferHomeWidget = (
  instanceId: string,
  deferBelowFold: boolean,
  initialWidgetIds: Set<string>,
  mountedDeferredIds: Set<string>,
): boolean =>
  Platform.OS === "web" &&
  deferBelowFold &&
  !initialWidgetIds.has(instanceId) &&
  !mountedDeferredIds.has(instanceId);

export const HomeWidgetsList = ({
  layout,
  widgets,
  startDate,
  endDate,
  dailyTargets,
  iconColor,
  chevronName,
  onDateChange,
  onHideAddon,
  deferBelowFold = false,
}: HomeWidgetsListProps) => {
  const visibleItems = useMemo(
    () => layout.filter((item) => item.visible !== false),
    [layout],
  );
  const {
    initialWidgetIds,
    mountedDeferredIds,
    deferredObserveReady,
    handleDeferredWidgetVisible,
  } = useDeferredWidgetState(visibleItems, deferBelowFold);

  const widgetsById = useMemo(
    () => new Map(widgets.map((widget) => [widget.id, widget])),
    [widgets],
  );

  const renderItem = useCallback(
    (item: LayoutItem) => {
      const descriptor = widgetsById.get(item.widgetId);
      if (
        shouldDeferHomeWidget(
          item.instanceId,
          deferBelowFold,
          initialWidgetIds,
          mountedDeferredIds,
        )
      ) {
        return (
          <DeferredWidgetPlaceholder
            instanceId={item.instanceId}
            height={resolveHomeWidgetPlaceholderHeight(
              descriptor?.sizing.minHeight,
            )}
            observe={deferredObserveReady}
            onVisible={handleDeferredWidgetVisible}
          />
        );
      }
      return (
        <HomeWidgetRenderer
          item={item}
          descriptor={descriptor}
          startDate={startDate}
          endDate={endDate}
          dailyTargets={dailyTargets}
          iconColor={iconColor}
          chevronName={chevronName}
          onDateChange={onDateChange}
          onHideAddon={onHideAddon}
        />
      );
    },
    [
      chevronName,
      dailyTargets,
      deferBelowFold,
      deferredObserveReady,
      endDate,
      handleDeferredWidgetVisible,
      iconColor,
      initialWidgetIds,
      mountedDeferredIds,
      onDateChange,
      onHideAddon,
      startDate,
      widgetsById,
    ],
  );

  return (
    <CustomizableScreenLayout
      screenId="home"
      initialHorizontalInset={24}
      items={layout}
      widgets={widgets}
      renderItem={renderItem}
    />
  );
};

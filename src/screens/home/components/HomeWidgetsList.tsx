import { useCallback, useMemo } from "react";
import CustomizableScreenLayout from "@/src/components/CustomizableScreenLayout";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  HomeWidgetRenderer,
  type HomeDailyTargetsSummary,
} from "../HomeWidgetRenderer";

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
};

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
}: HomeWidgetsListProps) => {
  const widgetsById = useMemo(
    () => new Map(widgets.map((widget) => [widget.id, widget])),
    [widgets],
  );

  const renderItem = useCallback(
    (item: LayoutItem) => (
      <HomeWidgetRenderer
        item={item}
        descriptor={widgetsById.get(item.widgetId)}
        startDate={startDate}
        endDate={endDate}
        dailyTargets={dailyTargets}
        iconColor={iconColor}
        chevronName={chevronName}
        onDateChange={onDateChange}
        onHideAddon={onHideAddon}
      />
    ),
    [
      chevronName,
      dailyTargets,
      endDate,
      iconColor,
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

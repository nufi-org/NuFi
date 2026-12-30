import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { FocusHighlightProvider } from "@/src/components/FocusHighlight";
import ScreenView from "@/src/components/ScreenView";
import { HomeHeaderSection } from "./components/HomeHeaderSection";
import { HomeWidgetsList } from "./components/HomeWidgetsList";
import { useHomeScreen } from "./useHomeScreen";

const Home = () => {
  const {
    scrollViewRef,
    contentRef,
    isEditMode,
    resolvedFocusSection,
    resolvedFocusNonce,
    iconColor,
    chevronName,
    layout,
    widgets,
    selectedDateRange,
    dailyTargets,
    handleDateChange,
    handleHideAddon,
  } = useHomeScreen();

  return (
    <SafeAreaView
      edges={["top"]}
      className="flex-1 bg-gray-50 dark:bg-zinc-950"
    >
      <ScreenView scrollable bounces scrollRef={scrollViewRef}>
        <View
          ref={contentRef}
          collapsable={false}
          className={
            isEditMode ? "p-3 pt-1 pb-4 gap-3" : "p-3 pt-1 pb-24 gap-3"
          }
        >
          <FocusHighlightProvider
            scrollViewRef={scrollViewRef}
            contentRef={contentRef}
            targetId={resolvedFocusSection}
            targetNonce={resolvedFocusNonce}
          >
            <HomeHeaderSection />
            <HomeWidgetsList
              layout={layout}
              widgets={widgets}
              startDate={selectedDateRange.startDate}
              endDate={selectedDateRange.endDate}
              dailyTargets={dailyTargets}
              iconColor={iconColor}
              chevronName={chevronName}
              onDateChange={handleDateChange}
              onHideAddon={handleHideAddon}
              deferBelowFold={!isEditMode && !resolvedFocusSection}
            />
          </FocusHighlightProvider>
        </View>
      </ScreenView>
    </SafeAreaView>
  );
};

export default Home;

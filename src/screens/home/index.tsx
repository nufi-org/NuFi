import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { FocusHighlightProvider } from "@/src/components/FocusHighlight";
import { ModeQuickAddButton } from "@/src/components/ModeQuickAddButton";
import ScreenView from "@/src/components/ScreenView";
import { useModeTokens } from "@/src/modes/useModeTokens";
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
  const modeTokens = useModeTokens();
  const shellTokens = modeTokens.surfaces.shellWidgets;

  return (
    <SafeAreaView
      edges={["top"]}
      className="flex-1 bg-gray-50 dark:bg-zinc-950"
    >
      <ScreenView scrollable bounces scrollRef={scrollViewRef}>
        <View
          ref={contentRef}
          collapsable={false}
          style={{
            gap: shellTokens.gap,
            paddingHorizontal: modeTokens.spacing.md,
            paddingTop: modeTokens.spacing.xs,
            paddingBottom: isEditMode ? modeTokens.spacing.lg : 96,
          }}
        >
          <FocusHighlightProvider
            scrollViewRef={scrollViewRef}
            contentRef={contentRef}
            targetId={resolvedFocusSection}
            targetNonce={resolvedFocusNonce}
          >
            <HomeHeaderSection />
            <ModeQuickAddButton />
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

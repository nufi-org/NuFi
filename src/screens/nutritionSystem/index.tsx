import { useRef, type ComponentRef } from "react";
import { ScrollView, View, type ScrollViewInstance } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import ScreenView from "@/src/components/ScreenView";
import { FocusHighlightProvider } from "@/src/components/FocusHighlight";
import StandardTierSection from "./components/StandardTierSection";
import RecommendedTierSection from "./components/RecommendedTierSection";
import PhysiologySection from "./components/PhysiologySection";
import ScheduleSection from "./components/ScheduleSection";
import EnergyMacrosSection from "./components/EnergyMacrosSection";
import CalibrationSection from "./components/CalibrationSection";
import CapabilitiesInsightsCard from "./components/CapabilitiesInsightsCard";
import { ScreenHeaderCard } from "./components/screenChrome/ScreenHeaderCard";
import { TierTabsBar } from "./components/screenChrome/TierTabsBar";
import { SectionErrorBoundary } from "./shared/SectionErrorBoundary";
import { useNutritionSystemController } from "./shared/useNutritionSystemController";

const NutritionSystemScreen = () => {
  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const contentRef = useRef<ComponentRef<typeof View> | null>(null);
  const c = useNutritionSystemController();

  const renderTierContent = () => {
    if (c.systemTier === "standard") {
      return (
        <SectionErrorBoundary resetKey="standard" testID="eb-standard">
          <StandardTierSection
            focusExpand={c.activeFocus?.expand}
            focusNonce={c.activeFocus?.nonce}
          />
        </SectionErrorBoundary>
      );
    }
    if (c.systemTier === "recommended") {
      return (
        <SectionErrorBoundary resetKey="recommended" testID="eb-recommended">
          <RecommendedTierSection
            focusExpand={c.activeFocus?.expand}
            focusNonce={c.activeFocus?.nonce}
          />
        </SectionErrorBoundary>
      );
    }
    return (
      <SectionErrorBoundary
        resetKey={`advanced:${c.activeTab}`}
        testID={`eb-${c.activeTab}`}
      >
        {c.activeTab === "physiology" ? (
          <PhysiologySection
            focusExpand={c.activeFocus?.expand}
            focusNonce={c.activeFocus?.nonce}
          />
        ) : null}
        {c.activeTab === "schedule" ? (
          <ScheduleSection
            focusDay={c.activeFocus?.day}
            focusExpand={c.activeFocus?.expand}
            focusNonce={c.activeFocus?.nonce}
          />
        ) : null}
        {c.activeTab === "macros" ? <EnergyMacrosSection /> : null}
        {c.activeTab === "calibration" ? <CalibrationSection /> : null}
      </SectionErrorBoundary>
    );
  };

  return (
    <SafeAreaView edges={["bottom"]} className="flex-1 bg-white dark:bg-black">
      <ScreenView>
        <ScrollView
          ref={scrollViewRef}
          className="flex-1"
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          <View ref={contentRef} collapsable={false} className="gap-4 p-4 pb-12">
            <FocusHighlightProvider
              scrollViewRef={scrollViewRef}
              contentRef={contentRef}
              targetId={c.activeFocus?.section ?? null}
              targetNonce={c.activeFocus?.nonce ?? null}
            >
              <ScreenHeaderCard
                systemTier={c.systemTier}
                subtitle={c.subtitle}
                summaryItems={c.summaryItems}
                onSelectTier={c.handleSelectTier}
              />

              {c.systemTier === "advanced" ? (
                <TierTabsBar
                  activeTab={c.activeTab}
                  onSelectTab={c.handleSelectTab}
                />
              ) : null}

              {c.contentReady ? (
                <>
                  {renderTierContent()}
                  <SectionErrorBoundary
                    resetKey="capabilities"
                    testID="eb-capabilities"
                  >
                    <CapabilitiesInsightsCard />
                  </SectionErrorBoundary>
                </>
              ) : null}
            </FocusHighlightProvider>
          </View>
        </ScrollView>
      </ScreenView>
    </SafeAreaView>
  );
};

export default NutritionSystemScreen;

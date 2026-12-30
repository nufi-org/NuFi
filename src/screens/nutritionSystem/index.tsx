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
import GuidanceEvidenceCard from "./components/GuidanceEvidenceCard";
import { ScreenHeaderCard } from "./components/screenChrome/ScreenHeaderCard";
import { TierTabsBar } from "./components/screenChrome/TierTabsBar";
import { SectionErrorBoundary } from "./shared/SectionErrorBoundary";
import { useNutritionSystemController } from "./shared/useNutritionSystemController";

type NutritionController = ReturnType<typeof useNutritionSystemController>;
type ActiveFocus = NonNullable<NutritionController["activeFocus"]>;

function AdvancedTierContent({
  activeTab,
  focusExpand,
  focusNonce,
  focusDay,
}: {
  activeTab: NutritionController["activeTab"];
  focusExpand?: ActiveFocus["expand"];
  focusNonce?: ActiveFocus["nonce"];
  focusDay?: ActiveFocus["day"];
}) {
  return (
    <SectionErrorBoundary resetKey={`advanced:${activeTab}`} testID={`eb-${activeTab}`}>
      {activeTab === "physiology" ? (
        <PhysiologySection focusExpand={focusExpand} focusNonce={focusNonce} />
      ) : null}
      {activeTab === "schedule" ? (
        <ScheduleSection focusDay={focusDay} focusExpand={focusExpand} focusNonce={focusNonce} />
      ) : null}
      {activeTab === "macros" ? <EnergyMacrosSection /> : null}
      {activeTab === "calibration" ? <CalibrationSection /> : null}
    </SectionErrorBoundary>
  );
}

function resolveTierFocus(activeFocus: NutritionController["activeFocus"]) {
  return {
    focusExpand: activeFocus?.expand,
    focusNonce: activeFocus?.nonce,
    focusDay: activeFocus?.day,
  };
}

function StandardTierContent(props: {
  focusExpand?: ActiveFocus["expand"];
  focusNonce?: ActiveFocus["nonce"];
}) {
  return (
    <SectionErrorBoundary resetKey="standard" testID="eb-standard">
      <StandardTierSection focusExpand={props.focusExpand} focusNonce={props.focusNonce} />
    </SectionErrorBoundary>
  );
}

function RecommendedTierContent(props: {
  focusExpand?: ActiveFocus["expand"];
  focusNonce?: ActiveFocus["nonce"];
}) {
  return (
    <SectionErrorBoundary resetKey="recommended" testID="eb-recommended">
      <RecommendedTierSection focusExpand={props.focusExpand} focusNonce={props.focusNonce} />
    </SectionErrorBoundary>
  );
}

function TierContent({ systemTier, activeTab, activeFocus }: NutritionController) {
  const focus = resolveTierFocus(activeFocus);
  if (systemTier === "standard") return <StandardTierContent {...focus} />;
  if (systemTier === "recommended") return <RecommendedTierContent {...focus} />;
  return <AdvancedTierContent activeTab={activeTab} {...focus} />;
}
const NutritionSystemScreen = () => {
  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const contentRef = useRef<ComponentRef<typeof View> | null>(null);
  const c = useNutritionSystemController();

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
                  <TierContent {...c} />
                  <SectionErrorBoundary
                    resetKey="capabilities"
                    testID="eb-capabilities"
                  >
                    <CapabilitiesInsightsCard />
                  </SectionErrorBoundary>
                  <SectionErrorBoundary
                    resetKey="guidance"
                    testID="eb-guidance"
                  >
                    <GuidanceEvidenceCard />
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

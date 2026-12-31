import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MODE_IDS } from "@/src/modes/types";
import { ModeCard } from "./ModeCard";
import { ModeContextRationale } from "./ModeContextRationale";
import { ModeCustomizer } from "./ModeCustomizer";
import { ModeDiffPreview } from "./ModeDiffPreview";
import {
  ModeCustomizeToggle,
  ModeMedicalDisclaimer,
  ModePrecedenceCard,
  ModeResetActions,
  ModeScreenHeading,
} from "./ModeScreenParts";
import { useModeScreenController } from "./useModeScreenController";

export default function ModeScreen() {
  const controller = useModeScreenController();
  const { palette, tokens, state, activeConfig, textAlign } = controller;

  return (
    <SafeAreaView
      edges={["bottom"]}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <ScrollView
        testID="modes-screen"
        contentContainerStyle={{ paddingBottom: tokens.spacing.xl }}
      >
        <View
          testID="modes-screen-content"
          style={{ direction: tokens.direction, padding: tokens.spacing.lg, gap: tokens.spacing.lg }}
        >
          <ModeScreenHeading
            palette={palette}
            textAlign={textAlign}
            activeModeLabel={controller.activeModeLabel}
            isActiveCustomized={activeConfig.isActiveCustomized}
          />
          <ModePrecedenceCard palette={palette} textAlign={textAlign} />
          <ModeContextRationale tokens={tokens} textAlign={textAlign} />
          <ModeResetActions
            palette={palette}
            size={controller.size}
            canResetActive={activeConfig.isActiveCustomized}
            hasStoredOverrides={controller.hasStoredOverrides}
            onResetActive={controller.handleResetActive}
            onResetAll={controller.handleResetAll}
          />
          {tokens.showMedicalDisclaimer ? (
            <ModeMedicalDisclaimer palette={palette} textAlign={textAlign} />
          ) : null}
          {MODE_IDS.map((modeId) => (
            <ModeCard
              key={modeId}
              modeId={modeId}
              state={state}
              tokens={tokens}
              isActive={state.modeId === modeId}
              isCustomized={controller.customizedIds.includes(modeId)}
              onSelect={controller.handleSelect}
            />
          ))}
          <ModeCustomizeToggle
            palette={palette}
            size={controller.size}
            showCustomizer={controller.showCustomizer}
            onToggle={() =>
              controller.setShowCustomizer((value) => !value)
            }
          />
          {controller.showCustomizer ? (
            <ModeCustomizer
              key={`${state.modeId}:${state.updatedAt}`}
              state={state}
              tokens={tokens}
              onApply={controller.handleApply}
              onReset={controller.handleResetActive}
              onBasePresetChange={controller.handleBasePresetChange}
            />
          ) : null}
          {controller.diffEntries.length > 0 ? (
            <ModeDiffPreview
              entries={controller.diffEntries}
              isDark={tokens.isDark}
              isRTL={tokens.isRTL}
            />
          ) : null}
          {controller.statusMessage ? (
            <Text
              testID="modes-status"
              accessibilityLiveRegion="polite"
              style={{ color: palette.muted, textAlign }}
            >
              {controller.statusMessage}
            </Text>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

import { Modal, ScrollView, View } from "react-native";
import {
  AnalyzerActionButtons,
  AnalyzerHeader,
  AnalyzerStatusViews,
} from "./AnalyzerStatusAndActions";
import { BodyMeasurementSection } from "./BodyMeasurementSection";
import { RoutineDescriptionField } from "./AnalyzerInputs";
import {
  BodyTypeSelector,
  GenderSelector,
  GoalSelector,
} from "./AnalyzerSelectors";
import type { AnalyzerBodyType, AnalyzerGender, AnalyzerGoal } from "./activityAnalyzerMath";
import { useAIActivityAnalyzer } from "./useAIActivityAnalyzer";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useModalFocusContainment } from "@/src/modes/useModalFocusContainment";

export interface AIActivityAnalyzerModalProps {
  visible: boolean;
  onClose: () => void;
  onApply: (resultData: {
    routineDescription: string;
    calculatedMultiplier: number;
    targetGoal: string;
    bodyType: string;
    estimatedBodyFat: number | null;
    gender: "male" | "female";
  }) => void;
  userWeight: number;
  userHeight: number;
  userAge: number;
}

export default function AIActivityAnalyzerModal({
  visible,
  onClose,
  onApply,
  userWeight = 70,
  userHeight = 175,
  userAge = 20,
}: AIActivityAnalyzerModalProps) {
  const tokens = useModeTokens();
  useModalFocusContainment(visible, "ai-activity-analyzer-modal", onClose);
  const analyzer = useAIActivityAnalyzer({ userWeight, userHeight, userAge });
  const handleSave = () => {
    onApply({
      routineDescription: analyzer.userDescription,
      calculatedMultiplier: analyzer.finalMultiplier,
      targetGoal: analyzer.userGoal,
      bodyType: analyzer.bodyType,
      estimatedBodyFat: analyzer.calculatedBodyFat,
      gender: analyzer.gender,
    });
    onClose();
  };
  return (
    <Modal
      visible={visible}
      animationType={tokens.reducedMotion ? "none" : "slide"}
      transparent={true}
    >
      <View className="flex-1 justify-end bg-black/70">
        <View
          testID="ai-activity-analyzer-modal"
          style={{
            padding: tokens.surfaces.modal.padding,
            gap: tokens.surfaces.modal.gap,
            direction: tokens.direction,
          }}
          className="max-h-[92%] rounded-t-3xl border-t border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
        >
          <AnalyzerHeader onClose={onClose} />
          <ScrollView showsVerticalScrollIndicator={false} className="gap-3.5">
            <GenderSelector
              gender={analyzer.gender}
              onChange={analyzer.setGender as (value: AnalyzerGender) => void}
            />
            <BodyTypeSelector
              bodyType={analyzer.bodyType}
              onChange={analyzer.setBodyType as (value: AnalyzerBodyType) => void}
            />
            <BodyMeasurementSection
              gender={analyzer.gender}
              waist={analyzer.waist}
              neck={analyzer.neck}
              hip={analyzer.hip}
              onChangeWaist={analyzer.setWaist}
              onChangeNeck={analyzer.setNeck}
              onChangeHip={analyzer.setHip}
            />
            <RoutineDescriptionField
              userDescription={analyzer.userDescription}
              onChangeDescription={analyzer.setUserDescription}
            />
            <GoalSelector
              userGoal={analyzer.userGoal}
              idealWeight={analyzer.idealWeight}
              onChange={analyzer.setUserGoal as (value: AnalyzerGoal) => void}
            />
            <AnalyzerStatusViews
              isAnalyzing={analyzer.isAnalyzing}
              analysisResult={analyzer.analysisResult}
            />
          </ScrollView>
          <AnalyzerActionButtons
            onCalculate={analyzer.handleAdvancedLocalAnalysis}
            onSave={handleSave}
          />
        </View>
      </View>
    </Modal>
  );
}

import { useTranslation } from "react-i18next";
import { TextField } from "../FormControls";

interface BodyFatNotesFieldsProps {
  visualAssessmentNotes: string;
  performanceNotes: string;
  onVisualAssessmentNotesChange: (value: string) => void;
  onPerformanceNotesChange: (value: string) => void;
}

export function BodyFatNotesFields({
  visualAssessmentNotes,
  performanceNotes,
  onVisualAssessmentNotesChange,
  onPerformanceNotesChange,
}: BodyFatNotesFieldsProps) {
  const { t } = useTranslation();
  return (
    <>
      <TextField
        label={t("nutritionSystem.body.visualNotes")}
        value={visualAssessmentNotes}
        onChangeText={onVisualAssessmentNotesChange}
        placeholder={t("nutritionSystem.body.visualNotesPlaceholder")}
      />
      <TextField
        label={t("nutritionSystem.body.performanceNotes")}
        value={performanceNotes}
        onChangeText={onPerformanceNotesChange}
        placeholder={t("nutritionSystem.body.performanceNotesPlaceholder")}
      />
    </>
  );
}

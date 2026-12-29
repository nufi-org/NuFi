import Button from "@/src/components/Button";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import { useLocalSearchParams, router } from "expo-router";
import * as Crypto from "expo-crypto";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView } from "react-native";
import { selectNutritionConflictOption } from "@/src/utils/nutritionLabel";
import type { NutritionFieldConflict } from "@/src/utils/nutritionLabel/labSessions";
import { LabDisabledView } from "./LabDisabledView";
import { NutritionLabelLabIntro } from "./NutritionLabelLabIntro";
import { NutritionLabelLabResults } from "./NutritionLabelLabResults";
import { useNutritionLabelLabData } from "./useNutritionLabelLabData";
import { useNutritionLabelLabExport } from "./useNutritionLabelLabExport";
import { useNutritionLabelLabReview } from "./useNutritionLabelLabReview";
import { useNutritionLabelLabScan } from "./useNutritionLabelLabScan";

export default function NutritionLabelLabScreen() {
  const { photo, sessionId: routeSessionId, normalizedRoi } =
    useLocalSearchParams<{
      photo?: string;
      sessionId?: string;
      normalizedRoi?: string;
    }>();
  const { t, i18n } = useTranslation();
  const [labMode, setLabMode] = useState(true);
  const generatedSessionId = useMemo(() => Crypto.randomUUID(), []);
  const sessionId = routeSessionId || generatedSessionId;
  const data = useNutritionLabelLabData({ sessionId, t });
  const scan = useNutritionLabelLabScan({
    photo,
    sessionId,
    language: i18n.language,
    normalizedRoi,
    labMode,
    setRecord: data.setRecord,
    applyReconciliation: data.applyReconciliation,
    setError: data.setError,
    t,
  });
  const review = useNutritionLabelLabReview({
    record: data.record,
    setRecord: data.setRecord,
    setReconciledFields: data.setReconciledFields,
    setError: data.setError,
    t,
  });
  const exporter = useNutritionLabelLabExport({
    record: data.record,
    setError: data.setError,
    t,
  });

  if (!getFeatureFlag("nutritionLabelLabEnabled")) {
    return <LabDisabledView t={t} onBack={() => router.back()} />;
  }

  const handleSelectConflictOption = (
    conflict: NutritionFieldConflict,
    frameId: string,
  ) => {
    data.setReconciledFields((current) =>
      selectNutritionConflictOption(conflict, frameId, current ?? []),
    );
    data.setConflicts((current) =>
      current.filter((entry) => entry !== conflict),
    );
  };

  return (
    <ScrollView className="flex-1 bg-white p-4 dark:bg-gray-900">
      <NutritionLabelLabIntro
        t={t}
        labMode={labMode}
        onToggleLabMode={setLabMode}
        photoReady={Boolean(photo)}
        isRunning={scan.isRunning}
        onRunScan={() => void scan.runScan()}
        error={data.error}
      />
      {data.record ? (
        <NutritionLabelLabResults
          record={data.record}
          conflicts={data.conflicts}
          reviewFields={data.reviewFields}
          exportLocation={exporter.exportLocation}
          t={t}
          onSelectConflictOption={handleSelectConflictOption}
          onApplyReview={review.applyReview}
          onExportBundle={() => void exporter.exportBundle()}
          onCaptureAnother={() =>
            router.push({
              pathname: "/camera",
              params: { sessionId: data.record?.sessionId },
            })
          }
        />
      ) : null}
      <Button label={t("General.BACK")} onPress={() => router.back()} />
    </ScrollView>
  );
}

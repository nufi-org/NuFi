import Button from "@/src/components/Button";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import { useLocalSearchParams, router } from "expo-router";
import * as Crypto from "expo-crypto";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView } from "react-native";
import { selectNutritionConflictOption } from "@/src/utils/nutritionLabel";
import type { NutritionFieldConflict } from "@/src/utils/nutritionLabel/labSessions";
import {
  cancelNutritionLabelLab,
  resetNutritionLabelLabEngine,
} from "@/src/utils/nutritionLabel/labRuntime";
import { LabDisabledView } from "./LabDisabledView";
import { NutritionLabelLabErrorBoundary } from "./NutritionLabelLabErrorBoundary";
import { NutritionLabelLabIntro } from "./NutritionLabelLabIntro";
import { NutritionLabelLabRecoveryPanel } from "./NutritionLabelLabRecoveryPanel";
import { NutritionLabelLabResults } from "./NutritionLabelLabResults";
import { useNutritionLabelLabData } from "./useNutritionLabelLabData";
import { useNutritionLabelLabExport } from "./useNutritionLabelLabExport";
import { useNutritionLabelLabReview } from "./useNutritionLabelLabReview";
import { useNutritionLabelLabScan } from "./useNutritionLabelLabScan";

type LabData = ReturnType<typeof useNutritionLabelLabData>;
type LabScan = ReturnType<typeof useNutritionLabelLabScan>;
type LabExporter = ReturnType<typeof useNutritionLabelLabExport>;

const resolveIntroError = (
  failure: LabScan["failure"],
  error: string,
): string => {
  if (failure) return "";
  return error;
};

const isScanActive = (scan: LabScan): boolean =>
  scan.isRunning || scan.isBackingOff;

const applyConflictOption = (input: {
  conflict: NutritionFieldConflict;
  frameId: string;
  data: LabData;
}): void => {
  const { conflict, frameId, data } = input;
  data.setReconciledFields((current) =>
    selectNutritionConflictOption(conflict, frameId, current ?? []),
  );
  data.setConflicts((current) =>
    current.filter((entry) => entry !== conflict),
  );
};

const RecoverySection = (props: {
  scan: LabScan;
  data: LabData;
  exporter: LabExporter;
  t: ReturnType<typeof useTranslation>["t"];
}) => {
  const { scan, data, exporter, t } = props;
  const failure = scan.failure;
  if (!failure) return null;
  return (
    <NutritionLabelLabRecoveryPanel
      failure={failure}
      hasRecord={Boolean(data.record)}
      isRunning={isScanActive(scan)}
      isBackingOff={scan.isBackingOff}
      canRetry={scan.canRetry}
      exportLocation={exporter.exportLocation}
      t={t}
      onRetry={() => void scan.runScan()}
      onManualEntry={() => void scan.startManualEntry()}
      onExportReplay={() => void exporter.exportBundle(failure.diagnostic)}
      onBack={() => router.back()}
    />
  );
};

const ResultsSection = (props: {
  data: LabData;
  exporter: LabExporter;
  review: ReturnType<typeof useNutritionLabelLabReview>;
  t: ReturnType<typeof useTranslation>["t"];
}) => {
  const { data, exporter, review, t } = props;
  const record = data.record;
  if (!record) return null;
  return (
    <NutritionLabelLabResults
      record={record}
      conflicts={data.conflicts}
      reviewFields={data.reviewFields}
      confidenceFields={
        data.reconciledFields?.length
          ? data.reconciledFields
          : record.result.fields
      }
      exportLocation={exporter.exportLocation}
      t={t}
      onSelectConflictOption={(conflict, frameId) =>
        applyConflictOption({ conflict, frameId, data })
      }
      onApplyReview={review.applyReview}
      onExportBundle={() => void exporter.exportBundle()}
      onCaptureAnother={() =>
        router.push({
          pathname: "/camera",
          params: { sessionId: record.sessionId },
        })
      }
    />
  );
};

const BackAction = (props: {
  visible: boolean;
  t: ReturnType<typeof useTranslation>["t"];
}) => {
  if (!props.visible) return null;
  return (
    <Button label={props.t("General.BACK")} onPress={() => router.back()} />
  );
};

function NutritionLabelLabContent() {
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
    currentRecord: data.record,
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
    failure: scan.failure,
    setError: data.setError,
    t,
  });
  if (!getFeatureFlag("nutritionLabelLabEnabled")) {
    return <LabDisabledView t={t} onBack={() => router.back()} />;
  }
  return (
    <ScrollView className="flex-1 bg-white p-4 dark:bg-gray-900">
      <NutritionLabelLabIntro
        t={t}
        labMode={labMode}
        onToggleLabMode={setLabMode}
        photoReady={Boolean(photo)}
        isRunning={isScanActive(scan)}
        onRunScan={() => void scan.runScan()}
        error={resolveIntroError(scan.failure, data.error)}
      />
      <RecoverySection scan={scan} data={data} exporter={exporter} t={t} />
      <ResultsSection data={data} exporter={exporter} review={review} t={t} />
      <BackAction visible={!scan.failure} t={t} />
    </ScrollView>
  );
}

export default function NutritionLabelLabScreen() {
  const [resetKey, setResetKey] = useState(0);
  const handleReset = () => {
    cancelNutritionLabelLab();
    void resetNutritionLabelLabEngine().catch(() => undefined);
    setResetKey((current) => current + 1);
  };
  return (
    <NutritionLabelLabErrorBoundary
      resetKey={resetKey}
      onReset={handleReset}
      onBack={() => router.back()}
    >
      <NutritionLabelLabContent key={resetKey} />
    </NutritionLabelLabErrorBoundary>
  );
}

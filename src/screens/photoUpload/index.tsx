import Button from "@/src/components/Button";
import ProgressBar from "@/src/components/ProgressBar";
import usePhotoSearch from "@/src/query/hooks/usePhotoSearch";
import { router, useLocalSearchParams } from "expo-router";
import { Alert, Image, Switch, Text, useWindowDimensions, View } from "react-native";
import Animated, { BounceInUp } from "react-native-reanimated";
import { useEffect, useState } from "react";
import { useObjectUrlCleanup } from "@/src/hooks/useObjectUrlCleanup";
import { clamp } from "lodash";
import * as Crypto from "expo-crypto";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import { useTranslation } from "react-i18next";

function goBackOrCamera(): void {
  if (typeof router.canGoBack === "function" ? router.canGoBack() : true) {
    router.back();
    return;
  }
  router.replace("/camera");
}

function usePhotoUploadRedirect(params: {
  result: unknown;
  error: unknown;
  t: (key: string) => string;
}) {
  const { result, error, t } = params;
  useEffect(() => {
    if (result) {
      setTimeout(() => {
        router.replace({
          pathname: "/(auth)/(tabs)/(foods)",
          params: { resultsFromCamera: JSON.stringify(result) },
        });
      }, 1000);
    }

    if (error) {
      Alert.alert(t("photoUpload.errorTitle"), t("photoUpload.analysisFailed"));
      router.replace("/camera");
    }
  }, [result, error, t]);
}

function NutritionLabelLabPanel({
  photo,
  sessionId,
  normalizedRoi,
  t,
}: {
  photo: string;
  sessionId?: string;
  normalizedRoi?: string;
  t: (key: string) => string;
}) {
  const [labMode, setLabMode] = useState(true);
  const openLab = () =>
    router.push({
      pathname: "/nutritionLabelLab",
      params: {
        photo,
        sessionId: sessionId ?? Crypto.randomUUID(),
        normalizedRoi,
      },
    });

  return (
    <View className="w-full gap-2">
      <View className="flex-row items-center justify-between">
        <Text className="text-black dark:text-white">{t("nutritionLabelLab.toggle")}</Text>
        <Switch value={labMode} onValueChange={setLabMode} />
      </View>
      {labMode ? (
        <Button
          label={t("nutritionLabelLab.runScan")}
          prefetchHref="/nutritionLabelLab"
          onPress={openLab}
        />
      ) : null}
    </View>
  );
}

function PhotoUploadProgress({
  isLoading,
  progress,
  result,
  t,
}: {
  isLoading: boolean;
  progress: number;
  result: unknown;
  t: (key: string) => string;
}) {
  const title = isLoading ? t("photoUpload.analyzing") : t("photoUpload.analyzeTitle");
  return (
    <>
      <Text className="text-center text-lg font-bold text-black dark:text-white">{title}</Text>
      {isLoading && <ProgressBar value={(result ? 1 : progress) * 100} />}
      <Text className="text-center text-sm text-gray-500 dark:text-gray-400">
        {t("photoUpload.analyzeDescription")}
      </Text>
    </>
  );
}

function PhotoUploadPrimaryButton({
  isLoading,
  onAnalyze,
  t,
}: {
  isLoading: boolean;
  onAnalyze: () => void;
  t: (key: string) => string;
}) {
  const label = isLoading ? t("General.CANCEL") : t("photoUpload.uploadAndAnalyze");
  const handlePress = () => {
    if (isLoading) {
      router.replace("/camera");
      return;
    }
    onAnalyze();
  };
  return <Button label={label} onPress={handlePress} />;
}

const PhotoUploadScreen = () => {
  const { t } = useTranslation();
  const { photo, sessionId, normalizedRoi } = useLocalSearchParams<{
    photo?: string;
    sessionId?: string;
    normalizedRoi?: string;
  }>();

  const { width } = useWindowDimensions();

  const [progress, setProgress] = useState(0);
  const [analysisRequested, setAnalysisRequested] = useState(false);
  const labAvailable = getFeatureFlag("nutritionLabelLabEnabled");

  useObjectUrlCleanup(typeof photo === "string" ? photo : undefined);

  const { result, isLoading, error } = usePhotoSearch(
    photo as string,
    (value) => setProgress(clamp(value, 0, 1)),
    analysisRequested,
  );
  usePhotoUploadRedirect({ result, error, t });

  return (
    <View className="flex-1 items-center justify-between gap-4 p-4 pb-16">
      <Animated.View
        entering={BounceInUp.duration(500).springify()}
        className="flex-1 items-center justify-center gap-4"
      >
        <Image
          source={{ uri: photo as string }}
          style={{
            width: width * 0.8,
            height: width * 0.8,
            borderRadius: 20,
            resizeMode: "cover",
            borderWidth: 1,
            borderColor: "red",
            aspectRatio: 1,
          }}
        />
      </Animated.View>

      <View className="mb-16 items-center justify-center gap-4 rounded-2xl bg-gray-100 p-4 dark:bg-gray-800">
        <PhotoUploadProgress isLoading={isLoading} progress={progress} result={result} t={t} />
        <View className="w-full flex-row gap-2">
          {labAvailable && !isLoading ? (
            <NutritionLabelLabPanel
              photo={photo as string}
              sessionId={sessionId}
              normalizedRoi={normalizedRoi}
              t={t}
            />
          ) : null}
          <PhotoUploadPrimaryButton
            isLoading={isLoading}
            onAnalyze={() => setAnalysisRequested(true)}
            t={t}
          />
          {!isLoading && (
            <Button
              label={t("General.BACK")}
              onPress={goBackOrCamera}
            />
          )}
        </View>
      </View>
    </View>
  );
};

export default PhotoUploadScreen;

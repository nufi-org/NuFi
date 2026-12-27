import { translateText } from "@/src/i18n";
import Button from "@/src/components/Button";
import ProgressBar from "@/src/components/ProgressBar";
import usePhotoSearch from "@/src/query/hooks/usePhotoSearch";
import { router, useLocalSearchParams } from "expo-router";
import { Alert, Image, Switch, Text, useWindowDimensions, View } from "react-native";
import Animated, { BounceInUp } from "react-native-reanimated";
import { useEffect, useState } from "react";
import { clamp } from "lodash";
import * as Crypto from "expo-crypto";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import { useTranslation } from "react-i18next";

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
  const [labMode, setLabMode] = useState(false);
  const labAvailable = getFeatureFlag("nutritionLabelLabEnabled");

  const { result, isLoading, error } = usePhotoSearch(
    photo as string,
    (value) => setProgress(clamp(value, 0, 1)),
    analysisRequested,
  );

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
      Alert.alert("Error", error.message);
      router.replace("/camera");
    }
  }, [result, error]);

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
        <Text className="text-center text-lg font-bold text-black dark:text-white">
          {isLoading
            ? translateText("Analyzing your photo...")
            : translateText("Analyze food in this photo")}
        </Text>
        {isLoading && <ProgressBar value={(result ? 1 : progress) * 100} />}
        <Text className="text-center text-sm text-gray-500 dark:text-gray-400">
          {translateText(
            "To identify food, the photo will be uploaded to the AI service when you continue. Your profile and food diary remain stored locally. ",
          )}
        </Text>

        <View className="w-full flex-row gap-2">
          {labAvailable && !isLoading ? (
            <View className="w-full gap-2">
              <View className="flex-row items-center justify-between">
                <Text className="text-black dark:text-white">
                  {t("nutritionLabelLab.toggle")}
                </Text>
                <Switch value={labMode} onValueChange={setLabMode} />
              </View>
              {labMode ? (
                <Button
                  label={t("nutritionLabelLab.runScan")}
                  onPress={() =>
                    router.push({
                      pathname: "/nutritionLabelLab",
                      params: {
                        photo: photo as string,
                        sessionId: sessionId ?? Crypto.randomUUID(),
                        normalizedRoi,
                      },
                    })
                  }
                />
              ) : null}
            </View>
          ) : null}
          <Button
            label={isLoading ? translateText("Cancel") : translateText("Upload photo and analyze")}
            onPress={() => {
              if (isLoading) {
                router.replace("/camera");
              } else {
                setAnalysisRequested(true);
              }
            }}
          />
          {!isLoading && (
            <Button
              label={translateText("Back")}
              onPress={() => {
                if (typeof router.canGoBack === "function" ? router.canGoBack() : true) {
                  router.back();
                } else {
                  router.replace("/camera");
                }
              }}
            />
          )}
        </View>
      </View>
    </View>
  );
};

export default PhotoUploadScreen;

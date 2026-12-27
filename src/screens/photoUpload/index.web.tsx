import { translateText } from "@/src/i18n";
import Button from "@/src/components/Button";
import ProgressBar from "@/src/components/ProgressBar";
import { fetchSearchFoodByImage } from "@/src/utils/services/photoSearch.web";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Image, Switch, Text, useWindowDimensions, View } from "react-native";
import { clamp } from "lodash";
import * as Crypto from "expo-crypto";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import { useTranslation } from "react-i18next";

const PhotoUploadWebScreen = () => {
  const { photo, sessionId, normalizedRoi } = useLocalSearchParams<{
    photo: string;
    sessionId?: string;
    normalizedRoi?: string;
  }>();
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const [progress, setProgress] = useState(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [labMode, setLabMode] = useState(false);
  const labAvailable = getFeatureFlag("nutritionLabelLabEnabled");

  useEffect(() => {
    return () => {
      if (photo?.startsWith("blob:")) {
        URL.revokeObjectURL(photo);
      }
    };
  }, [photo]);

  const showSampleResult = async () => {
    if (!photo || isAnalyzing) return;

    setIsAnalyzing(true);
    try {
      const result = await fetchSearchFoodByImage(photo, (value) => {
        setProgress(clamp(value, 0, 1));
      });
      router.replace({
        pathname: "/(auth)/(tabs)/(foods)",
        params: { resultsFromCamera: JSON.stringify(result.data) },
      });
    } catch (error) {
      Alert.alert(
        "Web preview unavailable",
        error instanceof Error ? error.message : "Please choose another image.",
      );
      setIsAnalyzing(false);
    }
  };

  return (
    <View className="flex-1 items-center justify-between gap-4 p-4 pb-16">
      {photo ? (
        <Image
          source={{ uri: photo }}
          style={{
            width: width * 0.8,
            height: width * 0.8,
            maxHeight: 420,
            maxWidth: 420,
            borderRadius: 20,
            resizeMode: "cover",
          }}
        />
      ) : (
        <Text className="flex-1 text-center text-base text-gray-700 dark:text-gray-200">
          {translateText(
            "No image was selected. Return to the camera page and choose an image. ",
          )}
        </Text>
      )}

      <View className="w-full items-center justify-center gap-4 rounded-2xl bg-gray-100 p-4 dark:bg-gray-800">
        <Text className="text-center text-lg font-bold text-black dark:text-white">
          {isAnalyzing
            ? translateText("Preparing sample result...")
            : translateText("Web-only preview")}
        </Text>
        {isAnalyzing && <ProgressBar value={progress * 100} />}
        <Text className="text-center text-sm text-gray-500 dark:text-gray-400">
          {translateText(
            "This temporary web demo keeps the image in your browser and displays a sample food from the local catalog. It does not upload the image or perform AI analysis. ",
          )}
        </Text>
        <View className="w-full gap-2">
          {labAvailable ? (
            <>
              <View className="flex-row items-center justify-between">
                <Text className="text-black dark:text-white">
                  {t("nutritionLabelLab.toggle")}
                </Text>
                <Switch value={labMode} onValueChange={setLabMode} />
              </View>
              {labMode ? (
                <Button
                  label={t("nutritionLabelLab.runScan")}
                  disabled={!photo || isAnalyzing}
                  onPress={() =>
                    router.push({
                      pathname: "/nutritionLabelLab",
                      params: {
                        photo,
                        sessionId: sessionId ?? Crypto.randomUUID(),
                        normalizedRoi,
                      },
                    })
                  }
                />
              ) : null}
            </>
          ) : null}
          <Button
            label={
              isAnalyzing
                ? translateText("Preparing...")
                : translateText("Show local sample result")
            }
            disabled={!photo || isAnalyzing}
            onPress={showSampleResult}
          />
          <Button
            label={translateText("Back")}
            disabled={isAnalyzing}
            onPress={() => {
              if (typeof router.canGoBack === "function" ? router.canGoBack() : true) {
                router.back();
              } else {
                router.replace("/camera");
              }
            }}
          />
        </View>
      </View>
    </View>
  );
};

export default PhotoUploadWebScreen;

import Button from "@/src/components/Button";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import { CameraPermissionFallback } from "./CameraOverlays";

type CameraStatus =
  | "requesting"
  | "ready"
  | "denied"
  | "unavailable"
  | "error";

const getErrorName = (error: unknown): string =>
  typeof DOMException !== "undefined" && error instanceof DOMException
    ? error.name
    : typeof error === "object" && error !== null && "name" in error
      ? String((error as { name?: unknown }).name)
      : "";

const isPermissionDeniedError = (error: unknown): boolean =>
  ["NotAllowedError", "SecurityError", "PermissionDeniedError"].includes(
    getErrorName(error),
  );

const isCameraUnavailableError = (error: unknown): boolean =>
  [
    "NotFoundError",
    "DevicesNotFoundError",
    "NotReadableError",
    "TrackStartError",
    "AbortError",
  ].includes(getErrorName(error));

export default function CameraWeb() {
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const nutritionLabelMode = getFeatureFlag("nutritionLabelLabEnabled");
  const [photo, setPhoto] = useState<string>();
  const [status, setStatus] = useState<CameraStatus>("requesting");
  const [videoReady, setVideoReady] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureError, setCaptureError] = useState<string>();
  const [roiPreset, setRoiPreset] = useState<"full" | "label" | "tight">("label");
  const normalizedRoi = getNormalizedRoi(roiPreset);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestIdRef = useRef(0);
  const photoRef = useRef<string | undefined>(undefined);
  const handedOffRef = useRef(false);

  useEffect(() => {
    photoRef.current = photo;
  }, [photo]);

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.getTracks().forEach((track) => track.stop());
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    stopStream();
    setVideoReady(false);
    setCaptureError(undefined);
    setStatus("requesting");
    try {
      const mediaDevices =
        typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
      if (!mediaDevices || typeof mediaDevices.getUserMedia !== "function") {
        if (requestId === requestIdRef.current) {
          setStatus("unavailable");
        }
        return;
      }
      let stream: MediaStream;
      try {
        stream = await mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
      } catch (error) {
        if (
          typeof DOMException !== "undefined" &&
          error instanceof DOMException &&
          error.name === "OverconstrainedError"
        ) {
          stream = await mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        } else {
          throw error;
        }
      }
      if (requestId !== requestIdRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setStatus("ready");
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      setStatus(
        isPermissionDeniedError(error)
          ? "denied"
          : isCameraUnavailableError(error)
            ? "unavailable"
            : "error",
      );
    }
  }, [stopStream]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void startCamera();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      requestIdRef.current += 1;
      stopStream();
      if (!handedOffRef.current && photoRef.current?.startsWith("blob:")) {
        URL.revokeObjectURL(photoRef.current);
        photoRef.current = undefined;
      }
    };
  }, [startCamera, stopStream]);

  useEffect(() => {
    if (status !== "ready" || photo) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    if (video.srcObject !== stream) {
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      void video.play().catch(() => undefined);
    }
  }, [status, photo]);

  const replacePhoto = useCallback(
    (nextPhoto: string) => {
      if (photoRef.current?.startsWith("blob:")) {
        URL.revokeObjectURL(photoRef.current);
      }
      photoRef.current = nextPhoto;
      handedOffRef.current = false;
      setPhoto(nextPhoto);
      setCaptureError(undefined);
    },
    [],
  );

  const takePhoto = useCallback(async () => {
    if (isCapturing || status !== "ready") return;
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    setIsCapturing(true);
    setCaptureError(undefined);
    try {
      const scale = Math.min(
        1,
        2048 / Math.max(video.videoWidth, video.videoHeight),
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) {
        throw new Error("Canvas 2D context unavailable.");
      }
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) =>
            result ? resolve(result) : reject(new Error("Capture failed.")),
          "image/jpeg",
          0.92,
        );
      });
      const nextPhoto = URL.createObjectURL(blob);
      requestIdRef.current += 1;
      stopStream();
      setVideoReady(false);
      replacePhoto(nextPhoto);
    } catch {
      setCaptureError(t("camera.captureFailedMessage"));
    } finally {
      setIsCapturing(false);
    }
  }, [isCapturing, replacePhoto, status, stopStream, t]);

  const retake = useCallback(() => {
    if (photoRef.current?.startsWith("blob:")) {
      URL.revokeObjectURL(photoRef.current);
    }
    photoRef.current = undefined;
    handedOffRef.current = false;
    setPhoto(undefined);
    void startCamera();
  }, [startCamera]);

  const choosePhoto = useCallback(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const nextPhoto = URL.createObjectURL(file);
      requestIdRef.current += 1;
      stopStream();
      setVideoReady(false);
      replacePhoto(nextPhoto);
    };
    input.click();
  }, [replacePhoto, stopStream]);

  const continueToPreview = useCallback(() => {
    if (!photo) return;
    handedOffRef.current = true;
    router.push({
      pathname: "/photoUpload",
      params: {
        photo,
        ...(sessionId ? { sessionId } : {}),
        normalizedRoi: JSON.stringify(normalizedRoi),
      },
    });
  }, [normalizedRoi, photo, sessionId]);

  const navigateBack = useCallback(() => {
    handedOffRef.current = false;
    requestIdRef.current += 1;
    stopStream();
    if (typeof router.canGoBack === "function" ? router.canGoBack() : true) {
      router.back();
    } else {
      router.replace("/(auth)/(tabs)/(foods)");
    }
  }, [stopStream]);

  const statusMessage =
    status === "denied"
      ? t("camera.permissionDenied")
      : status === "unavailable"
        ? t("camera.permissionUnavailable")
        : status === "error"
          ? t("camera.openFailed")
          : undefined;

  return (
    <View style={{ direction: isRTL ? "rtl" : "ltr" }} className="flex-1 bg-black">
      <View className="relative min-h-0 flex-1 overflow-hidden">
        {photo ? (
          <Image
            source={{ uri: photo }}
            style={{ width: "100%", height: "100%", resizeMode: "cover" }}
            className="absolute inset-0 h-full w-full"
            accessibilityLabel={t("camera.previewHint")}
          />
        ) : status === "ready" ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={() => setVideoReady(true)}
            onCanPlay={() => setVideoReady(true)}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              backgroundColor: "#000",
            }}
          />
        ) : (
          <CameraPermissionFallback
            hasPermission={status === "unavailable"}
            message={statusMessage}
            requesting={status === "requesting"}
            onRequestPermission={() => void startCamera()}
          />
        )}

        {(photo || status === "ready") && nutritionLabelMode ? (
          <View pointerEvents="none" className="absolute inset-0 z-10">
            <View
              style={{
                position: "absolute",
                left: `${normalizedRoi.x * 100}%`,
                top: `${normalizedRoi.y * 100}%`,
                width: `${normalizedRoi.width * 100}%`,
                height: `${normalizedRoi.height * 100}%`,
              }}
              className="rounded-lg border-2 border-dashed border-lime-400"
            />
          </View>
        ) : null}

        <Pressable
          testID="camera-back-button"
          accessibilityRole="button"
          accessibilityLabel={t("General.BACK")}
          onPress={navigateBack}
          className="absolute left-4 top-4 z-30 flex-row items-center gap-1 rounded-full bg-black/60 px-3 py-2"
        >
          <Ionicons
            name={isRTL ? "arrow-forward" : "arrow-back"}
            size={20}
            color="#ffffff"
          />
          <Text className="text-xs font-semibold text-white">
            {t("General.BACK")}
          </Text>
        </Pressable>

        {captureError ? (
          <View className="absolute left-4 right-4 top-16 z-30 rounded-xl bg-red-950/90 px-3 py-2">
            <Text className="text-center text-xs font-semibold text-red-100">
              {captureError}
            </Text>
          </View>
        ) : null}

        {!photo && status === "ready" && !videoReady ? (
          <View
            pointerEvents="none"
            className="absolute inset-0 z-20 items-center justify-center"
          >
            <ActivityIndicator size="large" color="#a3e635" />
          </View>
        ) : null}

        {!photo && status === "ready" ? (
          <View className="absolute bottom-0 left-0 right-0 z-20 items-center gap-3 bg-black/45 px-4 pb-5 pt-4">
            {nutritionLabelMode ? (
              <View className="w-full items-center gap-2">
                <Text className="max-w-full text-center text-xs text-lime-100">
                  {t("nutritionLabelLab.framePrompt")}
                </Text>
                <View className="flex-row flex-wrap justify-center gap-2">
                  {(["full", "label", "tight"] as const).map((preset) => {
                    const optionLabel = t(`nutritionLabelLab.roi.${preset}`);
                    return (
                      <Pressable
                        key={preset}
                        accessibilityRole="button"
                        accessibilityLabel={`${t("nutritionLabelLab.roiPreset")}: ${optionLabel}`}
                        onPress={() => setRoiPreset(preset)}
                        className={`rounded-full px-3 py-1.5 ${
                          roiPreset === preset ? "bg-lime-400" : "bg-black/70"
                        }`}
                      >
                        <Text
                          className={`text-xs font-semibold ${
                            roiPreset === preset ? "text-black" : "text-white"
                          }`}
                        >
                          {optionLabel}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
            <Pressable
              testID="camera-capture-button"
              accessibilityRole="button"
              accessibilityLabel={
                isCapturing ? t("camera.capturing") : t("camera.takePicture")
              }
              onPress={() => void takePhoto()}
              disabled={!videoReady || isCapturing}
              style={{ opacity: !videoReady || isCapturing ? 0.5 : 1 }}
              className="h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-lime-400"
            >
              <Ionicons name="camera" size={26} color="#000000" />
            </Pressable>
            <Text className="text-xs font-semibold text-white">
              {isCapturing ? t("camera.capturing") : t("camera.takePicture")}
            </Text>
          </View>
        ) : null}
      </View>

      {photo ? (
        <View className="w-full gap-2 border-t border-gray-800 bg-gray-950 p-4">
          <Button
            label={t("nutritionLabelLab.continuePreview")}
            onPress={continueToPreview}
          />
          <View className="w-full flex-row gap-2">
            <View className="min-w-0 flex-1">
              <Button label={t("camera.retake")} onPress={retake} />
            </View>
            <View className="min-w-0 flex-1">
              <Button
                label={t("nutritionLabelLab.chooseAnotherImage")}
                onPress={choosePhoto}
              />
            </View>
          </View>
        </View>
      ) : status !== "ready" && status !== "requesting" ? (
        <View className="w-full gap-2 border-t border-gray-800 bg-gray-950 p-4">
          <Button
            label={t("nutritionLabelLab.chooseImage")}
            onPress={choosePhoto}
          />
        </View>
      ) : null}
    </View>
  );
}

const getNormalizedRoi = (
  preset: "full" | "label" | "tight",
): { x: number; y: number; width: number; height: number } => {
  if (preset === "full") return { x: 0, y: 0, width: 1, height: 1 };
  if (preset === "tight") return { x: 0.2, y: 0.18, width: 0.6, height: 0.64 };
  return { x: 0.14, y: 0.12, width: 0.72, height: 0.76 };
};

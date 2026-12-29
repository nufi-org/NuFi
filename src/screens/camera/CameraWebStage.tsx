import { View } from "react-native";
import { CameraWebCapturePanel } from "./CameraWebCapturePanel";
import { CameraWebMediaPreview } from "./CameraWebMediaPreview";
import {
  CameraWebBackButton,
  CameraWebErrorBanner,
  CameraWebLoadingOverlay,
  CameraWebRoiOverlay,
} from "./CameraWebOverlays";
import type { CameraStatus, RoiPreset } from "./webCameraMedia";

interface CameraWebStageProps {
  photo?: string;
  status: CameraStatus;
  videoReady: boolean;
  captureError?: string;
  isCapturing: boolean;
  nutritionLabelMode: boolean;
  isRTL: boolean;
  roiPreset: RoiPreset;
  normalizedRoi: { x: number; y: number; width: number; height: number };
  assignVideoElement: (element: HTMLVideoElement | null) => void;
  statusMessage?: string;
  onSelectRoi: (preset: RoiPreset) => void;
  onRequestCamera: () => void;
  onVideoReady: () => void;
  onCapture: () => void;
  onBack: () => void;
}

export function CameraWebStage({
  photo,
  status,
  videoReady,
  captureError,
  isCapturing,
  nutritionLabelMode,
  isRTL,
  roiPreset,
  normalizedRoi,
  assignVideoElement,
  statusMessage,
  onSelectRoi,
  onRequestCamera,
  onVideoReady,
  onCapture,
  onBack,
}: CameraWebStageProps) {
  const showLive = !photo && status === "ready";
  return (
    <View className="relative min-h-0 flex-1 overflow-hidden">
      <CameraWebMediaPreview
        photo={photo}
        status={status}
        showLive={showLive}
        statusMessage={statusMessage}
        assignVideoElement={assignVideoElement}
        onRequestCamera={onRequestCamera}
        onVideoReady={onVideoReady}
      />
      {(photo || showLive) && nutritionLabelMode ? (
        <CameraWebRoiOverlay roi={normalizedRoi} />
      ) : null}
      <CameraWebBackButton isRTL={isRTL} onPress={onBack} />
      {captureError ? <CameraWebErrorBanner message={captureError} /> : null}
      {showLive && !videoReady ? <CameraWebLoadingOverlay /> : null}
      {showLive ? (
        <CameraWebCapturePanel
          nutritionLabelMode={nutritionLabelMode}
          roiPreset={roiPreset}
          onSelectRoi={onSelectRoi}
          isCapturing={isCapturing}
          videoReady={videoReady}
          onCapture={onCapture}
        />
      ) : null}
    </View>
  );
}

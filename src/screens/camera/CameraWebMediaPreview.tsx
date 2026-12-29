import { useTranslation } from "react-i18next";
import { Image } from "react-native";
import { CameraPermissionFallback } from "./CameraOverlays";
import type { CameraStatus } from "./webCameraMedia";

interface CameraWebMediaPreviewProps {
  photo?: string;
  status: CameraStatus;
  showLive: boolean;
  statusMessage?: string;
  assignVideoElement: (element: HTMLVideoElement | null) => void;
  onRequestCamera: () => void;
  onVideoReady: () => void;
}

export function CameraWebMediaPreview({
  photo,
  status,
  showLive,
  statusMessage,
  assignVideoElement,
  onRequestCamera,
  onVideoReady,
}: CameraWebMediaPreviewProps) {
  const { t } = useTranslation();
  if (photo) {
    return (
      <Image
        source={{ uri: photo }}
        style={{ width: "100%", height: "100%", resizeMode: "cover" }}
        className="absolute inset-0 h-full w-full"
        accessibilityLabel={t("camera.previewHint")}
      />
    );
  }
  if (showLive) {
    return (
      <video
        ref={assignVideoElement}
        autoPlay
        playsInline
        muted
        onLoadedMetadata={onVideoReady}
        onCanPlay={onVideoReady}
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
    );
  }
  return (
    <CameraPermissionFallback
      hasPermission={status === "unavailable"}
      message={statusMessage}
      requesting={status === "requesting"}
      onRequestPermission={onRequestCamera}
    />
  );
}

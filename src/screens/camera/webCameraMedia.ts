export type CameraStatus =
  | "requesting"
  | "ready"
  | "denied"
  | "unavailable"
  | "error";

export type RoiPreset = "full" | "label" | "tight";

const getErrorName = (error: unknown): string =>
  typeof DOMException !== "undefined" && error instanceof DOMException
    ? error.name
    : typeof error === "object" && error !== null && "name" in error
      ? String((error as { name?: unknown }).name)
      : "";

export const isPermissionDeniedError = (error: unknown): boolean =>
  ["NotAllowedError", "SecurityError", "PermissionDeniedError"].includes(
    getErrorName(error),
  );

export const isCameraUnavailableError = (error: unknown): boolean =>
  [
    "NotFoundError",
    "DevicesNotFoundError",
    "NotReadableError",
    "TrackStartError",
    "AbortError",
  ].includes(getErrorName(error));

export const resolveCameraErrorStatus = (error: unknown): CameraStatus => {
  if (isPermissionDeniedError(error)) return "denied";
  if (isCameraUnavailableError(error)) return "unavailable";
  return "error";
};

const isOverconstrainedError = (error: unknown): boolean =>
  typeof DOMException !== "undefined" &&
  error instanceof DOMException &&
  error.name === "OverconstrainedError";

const getMediaDevices = (): MediaDevices | undefined =>
  typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;

export const requestCameraStream = async (): Promise<MediaStream | null> => {
  const mediaDevices = getMediaDevices();
  if (!mediaDevices || typeof mediaDevices.getUserMedia !== "function") {
    return null;
  }
  try {
    return await mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
  } catch (error) {
    if (!isOverconstrainedError(error)) throw error;
    return mediaDevices.getUserMedia({ video: true, audio: false });
  }
};

export const stopStreamTracks = (stream: MediaStream): void => {
  stream.getTracks().forEach((track) => track.stop());
};

export const captureFrameToBlob = async (
  video: HTMLVideoElement,
): Promise<Blob> => {
  const scale = Math.min(
    1,
    2048 / Math.max(video.videoWidth, video.videoHeight),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D context unavailable.");
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) =>
        result ? resolve(result) : reject(new Error("Capture failed.")),
      "image/jpeg",
      0.92,
    );
  });
};

export const pickImageFile = (onSelected: (file: File) => void): void => {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.onchange = () => {
    const file = input.files?.[0];
    if (file) onSelected(file);
  };
  input.click();
};

export const isBlobUrl = (url: string | undefined): boolean =>
  Boolean(url?.startsWith("blob:"));

export const revokeBlobUrl = (url: string | undefined): void => {
  if (url && url.startsWith("blob:")) URL.revokeObjectURL(url);
};

export const getNormalizedRoi = (
  preset: RoiPreset,
): { x: number; y: number; width: number; height: number } => {
  if (preset === "full") return { x: 0, y: 0, width: 1, height: 1 };
  if (preset === "tight") return { x: 0.2, y: 0.18, width: 0.6, height: 0.64 };
  return { x: 0.14, y: 0.12, width: 0.72, height: 0.76 };
};

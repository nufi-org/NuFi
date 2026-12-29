import { useCallback, useEffect } from "react";
import { useCameraPhotoActions } from "./useCameraPhotoActions";
import { useCameraStream } from "./useCameraStream";

interface WebCameraControllerParams {
  sessionId?: string;
  normalizedRoi: { x: number; y: number; width: number; height: number };
  captureFailedMessage: string;
}

export function useWebCameraController(params: WebCameraControllerParams) {
  const stream = useCameraStream();
  const photoActions = useCameraPhotoActions({
    sessionId: params.sessionId,
    normalizedRoi: params.normalizedRoi,
    status: stream.status,
    finishCapture: stream.finishCapture,
    invalidateAndStop: stream.invalidateAndStop,
    startCamera: stream.startCamera,
    getVideoElement: stream.getVideoElement,
    captureFailedMessage: params.captureFailedMessage,
  });
  const { syncVideoElement } = stream;
  useEffect(() => {
    syncVideoElement(Boolean(photoActions.photo));
  }, [photoActions.photo, syncVideoElement]);
  const requestCamera = useCallback(() => {
    photoActions.clearCaptureError();
    void stream.startCamera();
  }, [photoActions, stream]);
  return { ...stream, ...photoActions, requestCamera };
}

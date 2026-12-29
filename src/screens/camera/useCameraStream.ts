import { useCallback, useEffect, useState } from "react";
import { useCameraStreamResources } from "./useCameraStreamResources";
import {
  requestCameraStream,
  resolveCameraErrorStatus,
  stopStreamTracks,
  type CameraStatus,
} from "./webCameraMedia";

export function useCameraStream() {
  const [status, setStatus] = useState<CameraStatus>("requesting");
  const [videoReady, setVideoReady] = useState(false);
  const resources = useCameraStreamResources({ status });
  const { beginRequest, assignStream, isCurrentRequest, stopStream } =
    resources;

  const startCamera = useCallback(async () => {
    const requestId = beginRequest();
    stopStream();
    setVideoReady(false);
    setStatus("requesting");
    try {
      const stream = await requestCameraStream();
      if (!stream) {
        if (isCurrentRequest(requestId)) setStatus("unavailable");
        return;
      }
      if (!isCurrentRequest(requestId)) {
        stopStreamTracks(stream);
        return;
      }
      assignStream(stream);
      setStatus("ready");
    } catch (error) {
      if (!isCurrentRequest(requestId)) return;
      setStatus(resolveCameraErrorStatus(error));
    }
  }, [assignStream, beginRequest, isCurrentRequest, stopStream]);

  const finishCapture = useCallback(() => {
    beginRequest();
    stopStream();
    setVideoReady(false);
  }, [beginRequest, stopStream]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void startCamera();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      beginRequest();
      stopStream();
    };
  }, [beginRequest, startCamera, stopStream]);

  return {
    ...resources,
    status,
    videoReady,
    setVideoReady,
    startCamera,
    finishCapture,
  };
}

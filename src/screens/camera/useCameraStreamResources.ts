import { useCallback, useRef } from "react";
import type { CameraStatus } from "./webCameraMedia";

const attachStreamToVideo = (
  video: HTMLVideoElement | null,
  stream: MediaStream | null,
) => {
  if (!video) return;
  if (!stream) return;
  if (video.srcObject === stream) return;
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  void video.play().catch(() => undefined);
};

export function useCameraStreamResources({ status }: { status: CameraStatus }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestIdRef = useRef(0);

  const beginRequest = useCallback(() => {
    requestIdRef.current += 1;
    return requestIdRef.current;
  }, []);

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

  const invalidateAndStop = useCallback(() => {
    requestIdRef.current += 1;
    stopStream();
  }, [stopStream]);

  const assignStream = useCallback((stream: MediaStream) => {
    streamRef.current = stream;
  }, []);

  const isCurrentRequest = useCallback(
    (requestId: number) => requestIdRef.current === requestId,
    [],
  );

  const getVideoElement = useCallback(() => videoRef.current, []);

  const bindVideoElement = useCallback((element: HTMLVideoElement | null) => {
    videoRef.current = element;
  }, []);

  const syncVideoElement = useCallback(
    (hasPhoto: boolean) => {
      if (status !== "ready") return;
      if (hasPhoto) return;
      attachStreamToVideo(videoRef.current, streamRef.current);
    },
    [status],
  );

  return {
    videoRef,
    streamRef,
    requestIdRef,
    beginRequest,
    assignStream,
    isCurrentRequest,
    stopStream,
    invalidateAndStop,
    getVideoElement,
    bindVideoElement,
    syncVideoElement,
  };
}

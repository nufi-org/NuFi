import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CameraStatus } from "./webCameraMedia";
import {
  captureFrameToBlob,
  pickImageFile,
  revokeBlobUrl,
} from "./webCameraMedia";

function useCameraPhotoState() {
  const [photo, setPhoto] = useState<string>();
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureError, setCaptureError] = useState<string>();
  const photoRef = useRef<string | undefined>(undefined);
  const handedOffRef = useRef(false);

  useEffect(() => {
    photoRef.current = photo;
  }, [photo]);

  useEffect(
    () => () => {
      if (!handedOffRef.current) revokeBlobUrl(photoRef.current);
    },
    [],
  );

  const replacePhoto = useCallback((nextPhoto: string) => {
    revokeBlobUrl(photoRef.current);
    photoRef.current = nextPhoto;
    handedOffRef.current = false;
    setPhoto(nextPhoto);
    setCaptureError(undefined);
  }, []);

  const clearCaptureError = useCallback(() => setCaptureError(undefined), []);
  const resetPhoto = useCallback(() => {
    revokeBlobUrl(photoRef.current);
    photoRef.current = undefined;
    handedOffRef.current = false;
    setPhoto(undefined);
    setCaptureError(undefined);
  }, []);
  const beginCapture = useCallback(() => {
    setCaptureError(undefined);
    setIsCapturing(true);
  }, []);
  const endCapture = useCallback(() => setIsCapturing(false), []);
  const failCapture = useCallback(
    (message: string) => setCaptureError(message),
    [],
  );
  const markHandedOff = useCallback((value: boolean) => {
    handedOffRef.current = value;
  }, []);

  return {
    photo,
    isCapturing,
    captureError,
    replacePhoto,
    clearCaptureError,
    resetPhoto,
    beginCapture,
    endCapture,
    failCapture,
    markHandedOff,
  };
}

interface TakePhotoParams {
  status: CameraStatus;
  captureFailedMessage: string;
  isCapturing: boolean;
  finishCapture: () => void;
  getVideoElement: () => HTMLVideoElement | null;
  replacePhoto: (url: string) => void;
  beginCapture: () => void;
  endCapture: () => void;
  failCapture: (message: string) => void;
}

function useTakePhotoAction(params: TakePhotoParams) {
  return useCallback(async () => {
    if (params.isCapturing) return;
    if (params.status !== "ready") return;
    const video = params.getVideoElement();
    if (!video) return;
    if (!video.videoWidth || !video.videoHeight) return;
    params.beginCapture();
    try {
      const blob = await captureFrameToBlob(video);
      params.finishCapture();
      params.replacePhoto(URL.createObjectURL(blob));
    } catch {
      params.failCapture(params.captureFailedMessage);
    } finally {
      params.endCapture();
    }
  }, [params]);
}

interface SourceActionParams {
  startCamera: () => Promise<void>;
  finishCapture: () => void;
  replacePhoto: (url: string) => void;
  resetPhoto: () => void;
}

function usePhotoSourceActions(params: SourceActionParams) {
  const retake = useCallback(() => {
    params.resetPhoto();
    void params.startCamera();
  }, [params]);
  const choosePhoto = useCallback(() => {
    pickImageFile((file) => {
      const nextPhoto = URL.createObjectURL(file);
      params.finishCapture();
      params.replacePhoto(nextPhoto);
    });
  }, [params]);
  return { retake, choosePhoto };
}

interface NavigationActionParams {
  photo?: string;
  sessionId?: string;
  normalizedRoi: { x: number; y: number; width: number; height: number };
  markHandedOff: (value: boolean) => void;
  invalidateAndStop: () => void;
}

function usePhotoNavigationActions(params: NavigationActionParams) {
  const continueToPreview = useCallback(() => {
    if (!params.photo) return;
    params.markHandedOff(true);
    router.push({
      pathname: "/photoUpload",
      params: {
        photo: params.photo,
        ...(params.sessionId ? { sessionId: params.sessionId } : {}),
        normalizedRoi: JSON.stringify(params.normalizedRoi),
      },
    });
  }, [params]);
  const navigateBack = useCallback(() => {
    params.markHandedOff(false);
    params.invalidateAndStop();
    if (typeof router.canGoBack === "function" ? router.canGoBack() : true) {
      router.back();
    } else {
      router.replace("/(auth)/(tabs)/(foods)");
    }
  }, [params]);
  return { continueToPreview, navigateBack };
}

interface CameraPhotoActionsParams {
  sessionId?: string;
  normalizedRoi: { x: number; y: number; width: number; height: number };
  status: CameraStatus;
  captureFailedMessage: string;
  finishCapture: () => void;
  invalidateAndStop: () => void;
  startCamera: () => Promise<void>;
  getVideoElement: () => HTMLVideoElement | null;
}

export function useCameraPhotoActions(params: CameraPhotoActionsParams) {
  const state = useCameraPhotoState();
  const takePhoto = useTakePhotoAction({
    status: params.status,
    captureFailedMessage: params.captureFailedMessage,
    isCapturing: state.isCapturing,
    finishCapture: params.finishCapture,
    getVideoElement: params.getVideoElement,
    replacePhoto: state.replacePhoto,
    beginCapture: state.beginCapture,
    endCapture: state.endCapture,
    failCapture: state.failCapture,
  });
  const sourceActions = usePhotoSourceActions({
    startCamera: params.startCamera,
    finishCapture: params.finishCapture,
    replacePhoto: state.replacePhoto,
    resetPhoto: state.resetPhoto,
  });
  const navigationActions = usePhotoNavigationActions({
    photo: state.photo,
    sessionId: params.sessionId,
    normalizedRoi: params.normalizedRoi,
    markHandedOff: state.markHandedOff,
    invalidateAndStop: params.invalidateAndStop,
  });
  return {
    photo: state.photo,
    isCapturing: state.isCapturing,
    captureError: state.captureError,
    clearCaptureError: state.clearCaptureError,
    takePhoto,
    ...sourceActions,
    ...navigationActions,
  };
}

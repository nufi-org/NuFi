import { useCallback, useEffect, useRef, useState } from "react";
import type { VoiceParsedItem, VoiceParseResult } from "@/src/utils/voiceMealParser";
import type { VoiceErrorKind, VoiceFlowState } from "./types";

export function useVoiceFlowState() {
  const [flowState, setFlowState] = useState<VoiceFlowState>("idle");
  const [spokenText, setSpokenText] = useState("");
  const [parseResult, setParseResult] = useState<VoiceParseResult | null>(null);
  const [items, setItems] = useState<VoiceParsedItem[]>([]);
  const [errorKind, setErrorKind] = useState<VoiceErrorKind | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [permissionCanAskAgain, setPermissionCanAskAgain] = useState(true);
  const [editingTranscript, setEditingTranscript] = useState(false);
  const isMountedRef = useRef(true);
  const enterErrorFallback = useCallback(
    (kind: VoiceErrorKind, customMessage?: string, canAskAgain = true) => {
      setErrorKind(kind);
      setErrorMessage(customMessage ?? null);
      setPermissionCanAskAgain(kind === "permission_denied" ? canAskAgain : true);
      setFlowState("error_fallback");
    },
    [],
  );
  const isMounted = useCallback(() => isMountedRef.current, []);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  return {
    flowState,
    setFlowState,
    spokenText,
    setSpokenText,
    parseResult,
    setParseResult,
    items,
    setItems,
    errorKind,
    setErrorKind,
    errorMessage,
    setErrorMessage,
    permissionCanAskAgain,
    setPermissionCanAskAgain,
    editingTranscript,
    setEditingTranscript,
    isMounted,
    enterErrorFallback,
  };
}

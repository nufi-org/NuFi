import { useEffect, useRef } from "react";

const isDevEnvironment = (): boolean =>
  typeof __DEV__ !== "undefined" && __DEV__;

export function useNormalModeGuardWarning(params: {
  screenId: string;
  editMode: boolean;
  normalizedInstanceIds: string[];
  collisionInstanceIds: string[];
}) {
  const warnedKeysRef = useRef<Set<string>>(new Set());
  const { screenId, editMode, normalizedInstanceIds, collisionInstanceIds } =
    params;

  useEffect(() => {
    warnedKeysRef.current = new Set();
  }, [editMode]);

  useEffect(() => {
    if (editMode) return;
    if (
      normalizedInstanceIds.length === 0 &&
      collisionInstanceIds.length === 0
    ) {
      return;
    }
    const key = `${screenId}|${normalizedInstanceIds.join(",")}|${collisionInstanceIds.join(",")}`;
    if (warnedKeysRef.current.has(key)) return;
    warnedKeysRef.current.add(key);
    if (!isDevEnvironment()) return;
    const reasons: string[] = [];
    if (normalizedInstanceIds.length > 0) {
      reasons.push(`normalized-geometry=${normalizedInstanceIds.join(",")}`);
    }
    if (collisionInstanceIds.length > 0) {
      reasons.push(`resolved-overlap=${collisionInstanceIds.join(",")}`);
    }
    console.warn(`[layout-guard] screen=${screenId} ${reasons.join(" ")}`);
  }, [collisionInstanceIds, editMode, normalizedInstanceIds, screenId]);
}

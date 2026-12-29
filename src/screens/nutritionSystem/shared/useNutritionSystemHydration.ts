import { useEffect, useRef, useState } from "react";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { createRevisionGuard } from "./revisionGuard";

export function useNutritionSystemHydration() {
  const [contentReady, setContentReady] = useState(false);
  const tierGuardRef = useRef(createRevisionGuard());
  const tabGuardRef = useRef(createRevisionGuard());
  const hydrate = useNutritionSystemStore((s) => s.hydrate);
  const flushPersistence = useNutritionSystemStore((s) => s.flushPersistence);

  useEffect(() => {
    const mountTierGuard = tierGuardRef.current;
    const mountTabGuard = tabGuardRef.current;
    hydrate();
    const rafId = requestAnimationFrame(() => {
      setContentReady(true);
    });
    return () => {
      mountTierGuard.invalidate();
      mountTabGuard.invalidate();
      cancelAnimationFrame(rafId);
      flushPersistence();
    };
  }, [hydrate, flushPersistence]);

  return { contentReady, tierGuardRef, tabGuardRef };
}

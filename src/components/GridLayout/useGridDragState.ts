import { useEffect, useRef } from "react";
import type { DragBoundsSnapshot } from "@/src/utils/itemBounds";
import type { GridSpan } from "@/src/utils/layoutGrid";
import {
  useGridDragHandlers,
  type UseGridDragStateParams,
} from "./useGridDragHandlers";

export type { UseGridDragStateParams } from "./useGridDragHandlers";

export const useGridDragState = (params: UseGridDragStateParams) => {
  const activeDragInstanceRef = useRef<string | null>(null);
  const activeDragSnapshotRef = useRef<DragBoundsSnapshot | null>(null);
  const lastReportedSpansRef = useRef<Record<string, GridSpan>>({});
  const pendingContainerWidthRef = useRef<number | null>(null);

  useEffect(() => {
    activeDragInstanceRef.current = null;
    activeDragSnapshotRef.current = null;
    lastReportedSpansRef.current = {};
    pendingContainerWidthRef.current = null;
  }, [params.layoutCacheKey]);

  return useGridDragHandlers({
    ...params,
    activeDragInstanceRef,
    activeDragSnapshotRef,
    lastReportedSpansRef,
    pendingContainerWidthRef,
  });
};

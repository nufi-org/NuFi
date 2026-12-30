import type { WaterCupBounds } from "../waterCupGestureMachine";
import type { DragNativeEvent } from "./heroDragResponseHelpers";

interface RectProvider {
  getBoundingClientRect: () => Partial<WaterCupBounds>;
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const hasRectProvider = (node: unknown): node is RectProvider => {
  if (!node || typeof node !== "object") return false;
  return (
    typeof (node as RectProvider).getBoundingClientRect === "function"
  );
};

export function readWebHeroBounds(node: unknown): WaterCupBounds | null {
  if (!hasRectProvider(node)) return null;
  const rect = node.getBoundingClientRect();
  const candidate: WaterCupBounds = {
    left: Number(rect.left),
    right: Number(rect.right),
    top: Number(rect.top),
    bottom: Number(rect.bottom),
    width: Number(rect.width),
    height: Number(rect.height),
  };
  if (!Object.values(candidate).every(isFiniteNumber)) return null;
  if (candidate.height <= 0) return null;
  return candidate;
}

export function fallbackGestureBounds(height: number): WaterCupBounds {
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 210;
  return {
    left: 0,
    right: 0,
    top: 0,
    bottom: safeHeight,
    width: 0,
    height: safeHeight,
  };
}

const readFiniteOrUndefined = (value: unknown): number | undefined =>
  isFiniteNumber(value) ? value : undefined;

export function resolveDragPointerY(
  nativeEvent: DragNativeEvent,
  isWeb: boolean,
): number | undefined {
  if (isWeb) {
    return (
      readFiniteOrUndefined(nativeEvent.clientY) ??
      readFiniteOrUndefined(nativeEvent.pageY) ??
      readFiniteOrUndefined(nativeEvent.locationY)
    );
  }
  return (
    readFiniteOrUndefined(nativeEvent.locationY) ??
    readFiniteOrUndefined(nativeEvent.clientY) ??
    readFiniteOrUndefined(nativeEvent.pageY)
  );
}

export function resolveDragPointer({
  nativeEvent,
  isWeb,
}: {
  nativeEvent: DragNativeEvent;
  isWeb: boolean;
}): { x: number; y: number } {
  if (isWeb) {
    const x =
      readFiniteOrUndefined(nativeEvent.clientX) ??
      readFiniteOrUndefined(nativeEvent.pageX) ??
      0;
    return { x, y: resolveDragPointerY(nativeEvent, true) ?? 0 };
  }
  const x =
    readFiniteOrUndefined(nativeEvent.locationX) ??
    readFiniteOrUndefined(nativeEvent.pageX) ??
    0;
  return { x, y: resolveDragPointerY(nativeEvent, false) ?? 0 };
}

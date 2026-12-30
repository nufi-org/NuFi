import type { useHeroDrag } from "./useHeroDrag";
import { useHeroDragGuards } from "./useHeroDragGuards";
import { useHeroDragHandlers } from "./useHeroDragHandlers";

export function useHeroDragResponders({
  drag,
  isWeb,
  isOverflowActive,
  triggerBounce,
}: {
  drag: ReturnType<typeof useHeroDrag>;
  isWeb: boolean;
  isOverflowActive: boolean;
  triggerBounce: () => void;
}) {
  const guards = useHeroDragGuards({ drag, isWeb, isOverflowActive });
  const handlers = useHeroDragHandlers({ drag, isWeb, triggerBounce });
  return {
    onLayout: guards.onLayout,
    onStartShouldSetResponder: guards.onStartShouldSetResponder,
    onMoveShouldSetResponder: guards.onMoveShouldSetResponder,
    onResponderGrant: handlers.onResponderGrant,
    onResponderMove: handlers.onResponderMove,
    onResponderRelease: handlers.onResponderRelease,
    onResponderTerminate: handlers.onResponderTerminate,
    onResponderEnd: handlers.onResponderEnd,
  };
}

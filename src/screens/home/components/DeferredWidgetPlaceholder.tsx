import { useEffect, useRef } from "react";
import { Platform, View } from "react-native";
import { HomeWidgetPlaceholder } from "../HomeWidgetPlaceholder";

type DeferredWidgetPlaceholderProps = {
  instanceId: string;
  height: number;
  observe: boolean;
  onVisible: (instanceId: string) => void;
};

const OBSERVER_ROOT_MARGIN = "600px 0px";

export const DeferredWidgetPlaceholder = ({
  instanceId,
  height,
  observe,
  onVisible,
}: DeferredWidgetPlaceholderProps) => {
  const viewRef = useRef<React.ComponentRef<typeof View>>(null);

  useEffect(() => {
    if (!observe || Platform.OS !== "web") return;
    const node = viewRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      onVisible(instanceId);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        onVisible(instanceId);
      },
      { rootMargin: OBSERVER_ROOT_MARGIN },
    );
    observer.observe(node as unknown as Element);
    return () => observer.disconnect();
  }, [instanceId, observe, onVisible]);

  return (
    <HomeWidgetPlaceholder
      instanceId={instanceId}
      height={height}
      viewRef={viewRef}
    />
  );
};

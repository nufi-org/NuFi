import { useCallback, useState } from "react";
import type { CatalogPickerFood } from "@/src/components/CatalogPickerModal";
import { snapshotFromPicker } from "./form";
import type { BuilderComponent } from "./types";

const applySwapSelection = ({
  components,
  key,
  food,
}: {
  components: BuilderComponent[];
  key: string;
  food: CatalogPickerFood;
}): BuilderComponent[] => {
  const snapshot = snapshotFromPicker(food);
  return components.map((component) =>
    component.key === key
      ? { ...component, foodId: food.id, snapshot }
      : component,
  );
};

const appendSelectedComponent = ({
  components,
  food,
}: {
  components: BuilderComponent[];
  food: CatalogPickerFood;
}): BuilderComponent[] => [
  ...components,
  {
    key: `${food.id}-${Date.now().toString(36)}-${components.length}`,
    foodId: food.id,
    quantity: "100",
    unit: "g",
    snapshot: snapshotFromPicker(food),
  },
];

export function useCatalogPicker({
  components,
  setComponents,
  touch,
}: {
  components: BuilderComponent[];
  setComponents: (updater: (prev: BuilderComponent[]) => BuilderComponent[]) => void;
  touch: () => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<"add" | "swap">("add");
  const [swapKey, setSwapKey] = useState<string | null>(null);
  const openAddPicker = useCallback(() => {
    setPickerMode("add");
    setSwapKey(null);
    setPickerOpen(true);
  }, []);
  const openSwapPicker = useCallback((key: string) => {
    setPickerMode("swap");
    setSwapKey(key);
    setPickerOpen(true);
  }, []);
  const closePicker = useCallback(() => {
    setPickerOpen(false);
    setSwapKey(null);
  }, []);
  const handlePickerSelect = useCallback(
    (food: CatalogPickerFood) => {
      let targetKey: string | null = null;
      if (pickerMode === "swap") targetKey = swapKey;
      if (targetKey) {
        setComponents((prev) =>
          applySwapSelection({ components: prev, key: targetKey, food }),
        );
      } else {
        setComponents((prev) =>
          appendSelectedComponent({ components: prev, food }),
        );
      }
      touch();
      setPickerOpen(false);
      setSwapKey(null);
    },
    [pickerMode, setComponents, swapKey, touch],
  );
  return {
    pickerOpen,
    pickerMode,
    openAddPicker,
    openSwapPicker,
    closePicker,
    handlePickerSelect,
  };
}

import React from "react";
import { Text } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import { SupplementEntrySection } from "../components/SupplementEntrySection";

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: {
      getFixedT: () => (key: string) => key,
    },
  }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({
    responsiveSize: (value: number) => value,
  }),
}));

const renderSection = (
  props?: Partial<React.ComponentProps<typeof SupplementEntrySection>>,
) => {
  const onInvalidDate = jest.fn();
  const onSave = jest.fn();
  let tree!: TestRenderer.ReactTestRenderer;

  act(() => {
    tree = TestRenderer.create(
      <SupplementEntrySection
        dateValid
        isSaving={false}
        onInvalidDate={onInvalidDate}
        onSave={onSave}
        {...props}
      />,
    );
  });

  return { tree, onInvalidDate, onSave };
};

describe("SupplementEntrySection", () => {
  it("queues a catalog supplement and saves it as a supplement food", () => {
    const { tree, onSave } = renderSection();

    act(() => {
      tree.root
        .findByProps({ testID: "supplements-add-queue-btn" })
        .props.onPress();
    });
    expect(
      tree.root.findAll((node) =>
        node.props.testID?.startsWith("supplements-queued-item-"),
      ).length,
    ).toBeGreaterThan(0);

    act(() => {
      tree.root.findByProps({ testID: "supplements-save-btn" }).props.onPress();
    });

    expect(onSave).toHaveBeenCalledWith([
      expect.objectContaining({
        source: "supplement",
        supplementInput: expect.objectContaining({
          nutrientId: "vitamin_d",
          amount: expect.any(Number),
          catalogId: expect.any(String),
        }),
      }),
    ]);
  });

  it("validates custom names and decimal doses before queuing", () => {
    const { tree, onSave } = renderSection();

    act(() => {
      tree.root
        .findByProps({ testID: "supplements-mode-custom" })
        .props.onPress();
    });
    act(() => {
      tree.root
        .findByProps({ testID: "supplements-add-queue-btn" })
        .props.onPress();
    });
    expect(
      tree.root
        .findByProps({ testID: "supplements-error-banner" })
        .findByType(Text).props.children,
    ).toBe("supplements.ui.invalidCustomNameError");
    expect(
      tree.root.findAll((node) =>
        node.props.testID?.startsWith("supplements-queued-item-"),
      ),
    ).toHaveLength(0);

    act(() => {
      tree.root
        .findByProps({ testID: "supplements-custom-name-input" })
        .props.onChangeText("Custom D");
    });
    act(() => {
      tree.root
        .findByProps({ testID: "supplements-dose-input" })
        .props.onChangeText("0");
    });
    act(() => {
      tree.root
        .findByProps({ testID: "supplements-add-queue-btn" })
        .props.onPress();
    });
    expect(
      tree.root
        .findByProps({ testID: "supplements-error-banner" })
        .findByType(Text).props.children,
    ).toBe("supplements.ui.invalidDoseError");

    act(() => {
      tree.root
        .findByProps({ testID: "supplements-dose-input" })
        .props.onChangeText("15,5");
    });
    act(() => {
      tree.root
        .findByProps({ testID: "supplements-add-queue-btn" })
        .props.onPress();
    });
    expect(
      tree.root.findAll((node) =>
        node.props.testID?.startsWith("supplements-queued-item-"),
      ).length,
    ).toBeGreaterThan(0);

    act(() => {
      tree.root.findByProps({ testID: "supplements-save-btn" }).props.onPress();
    });
    expect(onSave).toHaveBeenCalledWith([
      expect.objectContaining({
        name: "Custom D",
        supplementInput: expect.objectContaining({
          amount: 15.5,
          catalogId: undefined,
        }),
      }),
    ]);
  });

  it("does not save queued supplements when the date is invalid", () => {
    const { tree, onInvalidDate, onSave } = renderSection({ dateValid: false });

    act(() => {
      tree.root
        .findByProps({ testID: "supplements-add-queue-btn" })
        .props.onPress();
      tree.root.findByProps({ testID: "supplements-save-btn" }).props.onPress();
    });

    expect(onInvalidDate).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
    expect(
      tree.root
        .findByProps({ testID: "supplements-error-banner" })
        .findByType(Text).props.children,
    ).toBe("home.addMeal.INVALID_DATE");
  });
});

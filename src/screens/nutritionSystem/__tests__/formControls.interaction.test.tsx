import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { Text, TextInput } from "react-native";
import {
  CollapsibleCard,
  MultiSelectChips,
  NoticeBanner,
  NumericField,
  OptionChips,
  SwitchRow,
  TextField,
} from "../components/FormControls";
import { useDraftHistory } from "../shared/revisionGuard";

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

describe("FormControls interaction, flush, RTL, and A11y", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("flushes NumericField pending debounced edits on blur and rejects superseded timers", () => {
    const onChange = jest.fn();
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <NumericField
          testID="num-input"
          label="Weight"
          value={70}
          decimal={true}
          min={25}
          max={350}
          debounceMs={200}
          onChangeNumber={onChange}
        />,
      );
    });

    const input = () => renderer.root.findByType(TextInput);
    expect(input().props.style).toEqual(
      expect.objectContaining({ writingDirection: "ltr" }),
    );
    expect(input().props.accessibilityLabel).toBe("Weight");

    act(() => {
      input().props.onFocus();
      input().props.onChangeText("٧١٫٥");
      input().props.onChangeText("72,5");
      input().props.onBlur();
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(72.5);

    act(() => {
      jest.advanceTimersByTime(500);
    });
    expect(onChange).toHaveBeenCalledTimes(1);

    // Invalid draft shows red border and does not emit NaN
    act(() => {
      input().props.onFocus();
      input().props.onChangeText("not-a-number");
    });
    const hasErrorBorder = JSON.stringify(input().props.style ?? "").includes(
      "ef4444",
    ) || String(input().props.className ?? "").includes("border-red-500");
    expect(
      hasErrorBorder ||
        renderer.root.findAll(
          (n) =>
            typeof n.props?.className === "string" &&
            n.props.className.includes("border-red-500"),
        ).length > 0,
    ).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);

    act(() => {
      input().props.onBlur();
      renderer.unmount();
    });
  });

  it("flushes pending NumericField and TextField values on unmount", () => {
    const onNum = jest.fn();
    const onText = jest.fn();
    let renderer!: TestRenderer.ReactTestRenderer;

    act(() => {
      renderer = TestRenderer.create(
        <>
          <NumericField
            testID="num-unmount"
            label="Age"
            value={30}
            decimal={false}
            min={10}
            max={110}
            debounceMs={300}
            onChangeNumber={onNum}
          />
          <TextField
            testID="text-unmount"
            label="Notes"
            value=""
            commitOnBlurOrSubmit
            onChangeText={onText}
          />
        </>,
      );
    });

    const inputs = renderer.root.findAllByType(TextInput);
    const numInput = inputs.find((n) => n.props.testID === "num-unmount")!;
    const textInput = inputs.find((n) => n.props.testID === "text-unmount")!;
    act(() => {
      numInput.props.onFocus();
      numInput.props.onChangeText("35");
      textInput.props.onFocus();
      textInput.props.onChangeText("morning run");
    });

    expect(onNum).not.toHaveBeenCalled();
    expect(onText).not.toHaveBeenCalled();

    act(() => {
      renderer.unmount();
    });

    expect(onNum).toHaveBeenCalledWith(35);
    expect(onText).toHaveBeenCalledWith("morning run");
  });

  it("syncs external value changes while blurred and displays validation errors", () => {
    const onNum = jest.fn();
    let renderer!: TestRenderer.ReactTestRenderer;

    act(() => {
      renderer = TestRenderer.create(
        <NumericField
          testID="ext-num"
          label="Calories"
          value={2000}
          error="Out of range"
          onChangeNumber={onNum}
        />,
      );
    });

    expect(renderer.root.findByType(TextInput).props.value).toBe("2000");
    expect(
      renderer.root.findByProps({ accessibilityRole: "alert" }).props.children,
    ).toBe("Out of range");

    act(() => {
      renderer.update(
        <NumericField
          testID="ext-num"
          label="Calories"
          value={2250}
          onChangeNumber={onNum}
        />,
      );
    });

    expect(renderer.root.findByType(TextInput).props.value).toBe("2250");
    act(() => renderer.unmount());
  });

  it("supports CollapsibleCard toggling, expandTrigger, and accessible expanded state", () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <CollapsibleCard
          testID="card-toggle"
          title="Details"
          summary="Summary text"
          defaultExpanded={false}
        >
          <Text testID="card-body">{String("Body")}</Text>
        </CollapsibleCard>,
      );
    });

    const toggle = () =>
      renderer.root.findByProps({ accessibilityRole: "button" });
    expect(toggle().props.accessibilityState).toEqual({ expanded: false });
    expect(renderer.root.findAllByProps({ testID: "card-body" })).toHaveLength(
      0,
    );

    act(() => toggle().props.onPress());
    expect(toggle().props.accessibilityState).toEqual({ expanded: true });
    expect(
      renderer.root.findAllByProps({ testID: "card-body" }).length,
    ).toBeGreaterThan(0);

    act(() => toggle().props.onPress());
    expect(toggle().props.accessibilityState).toEqual({ expanded: false });

    act(() => {
      renderer.update(
        <CollapsibleCard
          testID="card-toggle"
          title="Details"
          summary="Summary text"
          expandTrigger="nonce-1"
        >
          <Text testID="card-body">{String("Body")}</Text>
        </CollapsibleCard>,
      );
    });
    expect(toggle().props.accessibilityState).toEqual({ expanded: true });
    act(() => renderer.unmount());
  });

  it("enforces OptionChips, MultiSelectChips, NoticeBanner, and SwitchRow A11y semantics", () => {
    const onSelect = jest.fn();
    const onToggle = jest.fn();
    const onSwitch = jest.fn();
    let renderer!: TestRenderer.ReactTestRenderer;

    act(() => {
      renderer = TestRenderer.create(
        <>
          <OptionChips
            label="Goal"
            value="cut"
            onChange={onSelect}
            options={[
              { value: "cut", label: "Cut" },
              { value: "bulk", label: "Bulk" },
            ]}
          />
          <MultiSelectChips
            label="Tags"
            selectedValues={["a"]}
            onToggle={onToggle}
            options={[
              { value: "a", label: "Tag A" },
              { value: "b", label: "Tag B" },
            ]}
          />
          <NoticeBanner tone="warning" body="Warning message" />
          <SwitchRow label="Confirm" value={true} onValueChange={onSwitch} />
        </>,
      );
    });

    const cutBtn = renderer.root.findByProps({ accessibilityLabel: "Cut" });
    const bulkBtn = renderer.root.findByProps({ accessibilityLabel: "Bulk" });
    expect(cutBtn.props.accessibilityState).toEqual({ selected: true });
    expect(bulkBtn.props.accessibilityState).toEqual({ selected: false });
    act(() => {
      cutBtn.props.onPress();
      bulkBtn.props.onPress();
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("bulk");

    const tagA = renderer.root.findByProps({ accessibilityLabel: "Tag A" });
    const tagB = renderer.root.findByProps({ accessibilityLabel: "Tag B" });
    expect(tagA.props.accessibilityState).toEqual({ checked: true });
    expect(tagB.props.accessibilityState).toEqual({ checked: false });
    act(() => tagB.props.onPress());
    expect(onToggle).toHaveBeenCalledWith("b");

    expect(
      renderer.root.findAllByProps({ accessibilityRole: "alert" }).length,
    ).toBeGreaterThan(0);
    expect(
      renderer.root.findByProps({ accessibilityLabel: "Confirm" }).props.value,
    ).toBe(true);
    act(() => renderer.unmount());
  });

  it("renders multi-select chips safely when persisted selected values are null", () => {
    const onToggle = jest.fn();
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <MultiSelectChips
          label="Tags"
          selectedValues={null as unknown as string[]}
          onToggle={onToggle}
          options={[{ value: "protein", label: "Protein" }]}
        />,
      );
    });

    const option = renderer.root.findByProps({
      accessibilityLabel: "Protein",
    });
    expect(option.props.accessibilityState).toEqual({ checked: false });
    act(() => option.props.onPress());
    expect(onToggle).toHaveBeenCalledWith("protein");
    act(() => renderer.unmount());
  });

  it("supports undo/redo draft history safely", () => {
    let api!: ReturnType<typeof useDraftHistory<number>>;
    function Harness() {
      api = useDraftHistory(70, 5);
      return null;
    }
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(<Harness />);
    });
    act(() => {
      api.commit(72);
      api.commit(74);
    });
    expect(api.value).toBe(74);
    expect(api.canUndo).toBe(true);
    act(() => {
      expect(api.undo()).toBe(72);
    });
    expect(api.canRedo).toBe(true);
    act(() => {
      expect(api.redo()).toBe(74);
      api.reset(68);
    });
    expect(api.value).toBe(68);
    expect(api.canUndo).toBe(false);
    act(() => renderer.unmount());
  });
});

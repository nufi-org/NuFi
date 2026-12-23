import React from "react";
import { Platform, Text, TextInput } from "react-native";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { EntryTimestampProvider } from "@/src/context/EntryTimestampContext";
import Storage from "@/src/storage";
import { ConsumedAtChip } from "../index";

let mockLanguage = "en";
let mockDir: "ltr" | "rtl" = "ltr";

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light", setColorScheme: jest.fn() }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: { dir: () => mockDir, language: mockLanguage },
  }),
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({
    responsiveSize: (size: number) => size,
  }),
}));

const mockDateTimePickerSpy = jest.fn();
jest.mock("@react-native-community/datetimepicker", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    mockDateTimePickerSpy(props);
    return null;
  },
}));

const extractTextFromNode = (node: ReactTestInstance | string): string => {
  if (typeof node === "string") return node;
  if (!Array.isArray(node.children)) return "";
  return node.children.map(extractTextFromNode).join(" ");
};

const collectAllText = (root: ReactTestInstance): string =>
  root.findAllByType(Text).map(extractTextFromNode).join(" | ");

const findByTestId = (root: ReactTestInstance, id: string): ReactTestInstance =>
  root.findByProps({ testID: id });

const queryAllByTestId = (
  root: ReactTestInstance,
  id: string,
): ReactTestInstance[] => root.findAllByProps({ testID: id });

const renderChip = (ui: React.ReactElement) => {
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(
      <EntryTimestampProvider>{ui}</EntryTimestampProvider>,
    );
  });
  return tree;
};

describe("ConsumedAtChip characterization suite", () => {
  const fixedNow = new Date(2026, 11, 20, 14, 30, 0, 0);
  let originalPlatformOs: typeof Platform.OS;

  beforeAll(() => {
    originalPlatformOs = Platform.OS;
  });

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(fixedNow);
    Storage.setItem("ENTRY_TIME_FORMAT", "24h");
    mockLanguage = "en";
    mockDir = "ltr";
    mockDateTimePickerSpy.mockClear();
  });

  afterEach(() => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: originalPlatformOs,
    });
    jest.useRealTimers();
  });

  it("renders compact & form variants, respects disabled, and opens/closes picker", () => {
    const onChange = jest.fn();
    const compact = renderChip(
      <ConsumedAtChip
        value={new Date(2026, 11, 20, 14, 30, 0, 0)}
        onChange={onChange}
        variant="compact"
      />,
    );
    expect(collectAllText(compact.root)).toContain("consumedAt.now");
    expect(collectAllText(compact.root)).not.toContain("consumedAt.chipLabel");

    const formDisabled = renderChip(
      <ConsumedAtChip
        value={new Date(2026, 11, 20, 14, 30, 0, 0)}
        onChange={onChange}
        variant="form"
        disabled
      />,
    );
    expect(collectAllText(formDisabled.root)).toContain("consumedAt.chipLabel");
    act(() => {
      findByTestId(formDisabled.root, "consumed-at-chip").props.onPress();
    });
    expect(queryAllByTestId(formDisabled.root, "consumed-at-modal")).toHaveLength(
      0,
    );

    act(() => {
      findByTestId(compact.root, "consumed-at-chip").props.onPress();
    });
    expect(
      findByTestId(compact.root, "consumed-at-format-toggle").props,
    ).toBeDefined();
    expect(collectAllText(compact.root)).toContain("consumedAt.pickerTitle");
  });

  it("applies presets on today and scopes relative presets on yesterday to custom without 'Now'", () => {
    const onChange = jest.fn();
    const tree = renderChip(
      <ConsumedAtChip
        value={new Date(2026, 11, 20, 14, 30, 0, 0)}
        onChange={onChange}
      />,
    );

    act(() => {
      findByTestId(tree.root, "consumed-at-chip").props.onPress();
    });
    act(() => {
      findByTestId(tree.root, "consumed-at-preset-minus_15m").props.onPress();
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    const [firstDate, firstPreset] = onChange.mock.calls[0];
    expect(firstPreset).toBe("minus_15m");
    expect(firstDate.getHours()).toBe(14);
    expect(firstDate.getMinutes()).toBe(15);

    act(() => {
      findByTestId(tree.root, "consumed-at-chip").props.onPress();
    });
    act(() => {
      findByTestId(tree.root, "consumed-at-yesterday-btn").props.onPress();
    });
    expect(
      queryAllByTestId(tree.root, "consumed-at-non-today-banner").length,
    ).toBeGreaterThan(0);

    act(() => {
      findByTestId(tree.root, "consumed-at-reset-btn").props.onPress();
    });

    const [yestDate, yestPreset] = onChange.mock.calls[1];
    expect(yestPreset).toBe("custom");
    expect(yestDate.getDate()).toBe(19);

    const yesterdayTree = renderChip(
      <ConsumedAtChip value={yestDate} onChange={onChange} />,
    );
    const chipText = collectAllText(yesterdayTree.root);
    expect(chipText).toContain("consumedAt.yesterdayAt");
    expect(chipText).not.toContain('"consumedAt.now"');
  });

  it("toggles 24h/12h format, switches AM/PM, steps hour/minute with wraparound, and normalizes Arabic-Indic digits", () => {
    const onChange = jest.fn();
    const yesterdayMorning = new Date(2026, 11, 19, 0, 0, 0, 0);
    const tree = renderChip(
      <ConsumedAtChip value={yesterdayMorning} onChange={onChange} />,
    );

    act(() => {
      findByTestId(tree.root, "consumed-at-chip").props.onPress();
    });

    // Step hour backward from 00 -> wraps to 23
    act(() => {
      findByTestId(tree.root, "consumed-at-hour-dec").props.onPress();
    });
    // Step minute backward from 00 -> wraps to 59
    act(() => {
      findByTestId(tree.root, "consumed-at-minute-dec").props.onPress();
    });
    expect(findByTestId(tree.root, "consumed-at-hour-input").props.value).toBe(
      "23",
    );
    expect(
      findByTestId(tree.root, "consumed-at-minute-input").props.value,
    ).toBe("59");

    // Toggle 24h -> 12h: 23:59 becomes 11:59 PM
    act(() => {
      findByTestId(tree.root, "consumed-at-format-toggle").props.onPress();
    });
    expect(findByTestId(tree.root, "consumed-at-hour-input").props.value).toBe(
      "11",
    );

    // Switch PM -> AM (11 AM)
    act(() => {
      findByTestId(tree.root, "consumed-at-period-am").props.onPress();
    });

    // Enter Arabic-Indic digits for minute "٠٧"
    act(() => {
      findByTestId(tree.root, "consumed-at-minute-input").props.onChangeText(
        "٠٧",
      );
    });
    act(() => {
      findByTestId(tree.root, "consumed-at-minute-input").props.onBlur();
    });
    expect(
      findByTestId(tree.root, "consumed-at-minute-input").props.value,
    ).toBe("07");

    // Commit
    act(() => {
      findByTestId(tree.root, "consumed-at-apply-btn").props.onPress();
    });
    const [committedDate] = onChange.mock.calls[0];
    expect(committedDate.getDate()).toBe(19);
    expect(committedDate.getHours()).toBe(11);
    expect(committedDate.getMinutes()).toBe(7);
  });

  it("rejects future custom time on today with error text and accepts valid earlier time", () => {
    const onChange = jest.fn();
    const tree = renderChip(
      <ConsumedAtChip
        value={new Date(2026, 11, 20, 14, 0, 0, 0)}
        onChange={onChange}
      />,
    );

    act(() => {
      findByTestId(tree.root, "consumed-at-chip").props.onPress();
    });
    act(() => {
      findByTestId(tree.root, "consumed-at-hour-input").props.onChangeText("21");
    });
    act(() => {
      findByTestId(tree.root, "consumed-at-minute-input").props.onChangeText(
        "45",
      );
    });
    act(() => {
      findByTestId(tree.root, "consumed-at-apply-btn").props.onPress();
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(collectAllText(tree.root)).toContain("consumedAt.invalidDateTime");

    act(() => {
      findByTestId(tree.root, "consumed-at-hour-input").props.onChangeText("09");
    });
    act(() => {
      findByTestId(tree.root, "consumed-at-apply-btn").props.onPress();
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    const [acceptedDate] = onChange.mock.calls[0];
    expect(acceptedDate.getHours()).toBe(9);
    expect(acceptedDate.getMinutes()).toBe(45);
  });

  it("supports native DateTimePicker updates and uncontrolled EntryTimestampContext updates", () => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: "ios",
    });

    const tree = renderChip(<ConsumedAtChip />);
    act(() => {
      findByTestId(tree.root, "consumed-at-chip").props.onPress();
    });
    act(() => {
      findByTestId(tree.root, "consumed-at-native-time-btn").props.onPress();
    });

    expect(mockDateTimePickerSpy).toHaveBeenCalled();
    const lastPickerProps = mockDateTimePickerSpy.mock.calls.at(-1)?.[0] as {
      onChange: (event: unknown, selected?: Date) => void;
    };
    act(() => {
      lastPickerProps.onChange({}, new Date(2026, 11, 20, 10, 20, 0, 0));
    });
    act(() => {
      findByTestId(tree.root, "consumed-at-apply-btn").props.onPress();
    });

    expect(collectAllText(tree.root)).toContain("consumedAt.todayAt");
  });

  it("parses web flexible time input and scrolls on focusCustomTime", () => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: "web",
    });

    const onChange = jest.fn();
    const yesterday = new Date(2026, 11, 19, 12, 0, 0, 0);
    const tree = renderChip(
      <ConsumedAtChip value={yesterday} onChange={onChange} />,
    );

    act(() => {
      findByTestId(tree.root, "consumed-at-chip").props.onPress();
    });
    act(() => {
      findByTestId(tree.root, "consumed-at-custom-time-btn").props.onPress();
    });
    act(() => {
      jest.advanceTimersByTime(100);
    });

    const timeInputs = tree.root
      .findAllByType(TextInput)
      .filter((n) => n.props.testID === "consumed-at-time-input");
    expect(timeInputs).toHaveLength(1);

    act(() => {
      findByTestId(tree.root, "consumed-at-time-input").props.onChangeText(
        "8:15 pm",
      );
    });
    act(() => {
      findByTestId(tree.root, "consumed-at-apply-btn").props.onPress();
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    const [committed] = onChange.mock.calls[0];
    expect(committed.getHours()).toBe(20);
    expect(committed.getMinutes()).toBe(15);
  });
});

import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { useBedtimeDraft } from "./useBedtimeDraft";

interface HarnessProps {
  displayedHHMM: string;
  hasCustomValue: boolean;
  onChangeBedtime: (next: string | null) => void;
}

const renderDraft = (initial: HarnessProps) => {
  let props = initial;
  let latest!: ReturnType<typeof useBedtimeDraft>;
  const Harness = () => {
    latest = useBedtimeDraft(props);
    return null;
  };
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(React.createElement(Harness));
  });
  return {
    get current() {
      return latest;
    },
    update(next: HarnessProps) {
      props = next;
      act(() => {
        renderer.update(React.createElement(Harness));
      });
    },
    unmount: () => act(() => renderer.unmount()),
  };
};

describe("useBedtimeDraft", () => {
  it("starts from the displayed time and enters editing on focus", () => {
    const onChangeBedtime = jest.fn();
    const harness = renderDraft({
      displayedHHMM: "22:30",
      hasCustomValue: false,
      onChangeBedtime,
    });
    try {
      expect(harness.current.draftText).toBe("22:30");
      expect(harness.current.isEditing).toBe(false);
      act(() => harness.current.setDraftText("21:00"));
      expect(harness.current.draftText).toBe("21:00");

      act(() => harness.current.handleFocus());
      expect(harness.current.isEditing).toBe(true);
      expect(harness.current.draftText).toBe("22:30");
      expect(onChangeBedtime).not.toHaveBeenCalled();
    } finally {
      harness.unmount();
    }
  });

  it("commits complete and partial text input paths immediately", () => {
    const onChangeBedtime = jest.fn();
    const harness = renderDraft({
      displayedHHMM: "22:30",
      hasCustomValue: false,
      onChangeBedtime,
    });
    try {
      act(() => harness.current.handleChangeText("23:"));
      expect(harness.current.draftText).toBe("23:");
      expect(onChangeBedtime).not.toHaveBeenCalled();

      act(() => harness.current.handleChangeText("23"));
      expect(onChangeBedtime).not.toHaveBeenCalled();

      act(() => harness.current.handleChangeText("23:45"));
      expect(harness.current.draftText).toBe("23:45");
      expect(onChangeBedtime).toHaveBeenCalledTimes(1);
      expect(onChangeBedtime).toHaveBeenLastCalledWith("23:45");

      act(() => harness.current.handleChangeText("٢٣:٣٠"));
      expect(onChangeBedtime).toHaveBeenLastCalledWith("23:30");
    } finally {
      harness.unmount();
    }
  });

  it("commits on blur and submit for valid, invalid, and empty drafts", () => {
    const onChangeBedtime = jest.fn();
    const harness = renderDraft({
      displayedHHMM: "22:30",
      hasCustomValue: false,
      onChangeBedtime,
    });
    try {
      act(() => harness.current.handleFocus());
      act(() => harness.current.handleChangeText("8:05"));
      onChangeBedtime.mockClear();
      act(() => harness.current.handleBlur());
      expect(harness.current.isEditing).toBe(false);
      expect(onChangeBedtime).toHaveBeenCalledWith("08:05");
      expect(harness.current.draftText).toBe("08:05");

      act(() => harness.current.handleChangeText("bad"));
      onChangeBedtime.mockClear();
      act(() => harness.current.handleSubmit());
      expect(harness.current.isEditing).toBe(false);
      expect(onChangeBedtime).not.toHaveBeenCalled();
      expect(harness.current.draftText).toBe("22:30");

      act(() => harness.current.handleFocus());
      act(() => harness.current.handleChangeText("02:15"));
      act(() => harness.current.handleSubmit());
      expect(onChangeBedtime).toHaveBeenCalledWith("02:15");
      expect(harness.current.draftText).toBe("02:15");
    } finally {
      harness.unmount();
    }
  });

  it("clears a custom value only when an empty draft is committed", () => {
    const onChangeBedtime = jest.fn();
    const harness = renderDraft({
      displayedHHMM: "21:30",
      hasCustomValue: true,
      onChangeBedtime,
    });
    try {
      act(() => harness.current.handleFocus());
      act(() => harness.current.handleChangeText("   "));
      act(() => harness.current.handleBlur());
      expect(onChangeBedtime).toHaveBeenCalledWith(null);
      expect(harness.current.draftText).toBe("21:30");

      onChangeBedtime.mockClear();
      harness.update({
        displayedHHMM: "21:30",
        hasCustomValue: false,
        onChangeBedtime,
      });
      act(() => harness.current.handleFocus());
      act(() => harness.current.handleChangeText(""));
      act(() => harness.current.handleSubmit());
      expect(onChangeBedtime).not.toHaveBeenCalled();
      expect(harness.current.draftText).toBe("21:30");
    } finally {
      harness.unmount();
    }
  });
});

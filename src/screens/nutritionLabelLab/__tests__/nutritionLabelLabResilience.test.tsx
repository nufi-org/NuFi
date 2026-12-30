import React, { useState } from "react";
import { Text } from "react-native";
import Button from "@/src/components/Button";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import {
  resetFeatureFlagOverrides,
  setFeatureFlagOverrides,
} from "@/src/components/shared/featureFlags";
import {
  NutritionLabCaptureQualityError,
  NutritionLabEngineFailure,
  type NutritionLabErrorDiagnostic,
} from "@/src/utils/nutritionLabel/errors";
import type { NutritionLabSessionRecord } from "@/src/utils/nutritionLabel/labSessions";
import { NutritionLabelLabErrorBoundary } from "../NutritionLabelLabErrorBoundary";
import { NutritionLabelLabRecoveryPanel } from "../NutritionLabelLabRecoveryPanel";
import { NutritionLabelLabResults } from "../NutritionLabelLabResults";
import { buildScanFailure, type LabTranslate } from "../labHelpers";
import { useNutritionLabelLabData } from "../useNutritionLabelLabData";
import { useNutritionLabelLabScan } from "../useNutritionLabelLabScan";

const mockListRecords = jest.fn(async (..._args: unknown[]) => [] as NutritionLabSessionRecord[]);
const mockSaveRecord = jest.fn(async (record: NutritionLabSessionRecord, ..._rest: unknown[]) => record);
const mockUpdateRecord = jest.fn(async (..._args: unknown[]) => undefined);
const mockRunLab = jest.fn(async (..._args: unknown[]): Promise<NutritionLabSessionRecord> => {
  throw new Error("runNutritionLabelLab mock is not configured");
});
const mockCancelLab = jest.fn();
const mockResetLab = jest.fn(async (..._args: unknown[]) => undefined);
const mockFocusCleanups: (() => void)[] = [];

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en", dir: () => "ltr" },
  }),
}));

jest.mock("expo-router", () => ({
  useFocusEffect: (callback: () => void | (() => void)) => {
    const ReactLib = jest.requireActual("react");
    ReactLib.useEffect(() => {
      const cleanup = callback();
      if (typeof cleanup === "function") mockFocusCleanups.push(cleanup);
      return cleanup;
    }, [callback]);
  },
}));

jest.mock("expo-crypto", () => {
  let counter = 0;
  return {
    randomUUID: () => {
      counter += 1;
      return `uuid-${counter}`;
    },
  };
});

jest.mock("@/src/utils/nutritionLabel/labRuntime", () => ({
  runNutritionLabelLab: (...args: unknown[]) => mockRunLab(...args),
  cancelNutritionLabelLab: (...args: unknown[]) => mockCancelLab(...args),
  resetNutritionLabelLabEngine: (...args: unknown[]) => mockResetLab(...args),
}));

jest.mock("@/src/utils/nutritionLabel/labSessionStore", () => ({
  listNutritionLabRecords: (...args: unknown[]) => mockListRecords(...args),
  saveNutritionLabRecord: (...args: unknown[]) => mockSaveRecord(...(args as [NutritionLabSessionRecord])),
  updateNutritionLabRecord: (...args: unknown[]) => mockUpdateRecord(...args),
  getNutritionLabArtifact: jest.fn(async () => null),
}));

const t = ((key: string, params?: Record<string, unknown>) =>
  params ? `${key}:${Object.values(params).join("|")}` : key) as unknown as LabTranslate;
const flush = async () => {
  await new Promise<void>((resolve) => setImmediate(resolve));
};

const engineDiagnostic = (
  overrides: Partial<NutritionLabErrorDiagnostic> = {},
): NutritionLabErrorDiagnostic => ({
  category: "OCR_ENGINE_FAILURE",
  code: "ocr_engine_failure",
  errorName: "TypeError",
  message: "Cannot read properties of undefined (reading 'M_ID')",
  stage: "ocr",
  sessionId: "session-1",
  runId: "run-1",
  frameDimensions: { width: 640, height: 480 },
  cropBounds: { x: 89, y: 365, width: 461, height: 57 },
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockFocusCleanups.length = 0;
  setFeatureFlagOverrides({ nutritionLabelLabEnabled: true });
});

afterEach(() => {
  resetFeatureFlagOverrides();
});

describe("recovery panel taxonomy and actions", () => {
  it("shows engine failure as primary and keeps recovery actions usable", () => {
    const onRetry = jest.fn();
    const onManualEntry = jest.fn();
    const onExportReplay = jest.fn();
    const onBack = jest.fn();
    const failure = buildScanFailure(
      engineDiagnostic({ code: "ocr_circuit_open", circuitOpen: true }),
    );
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <NutritionLabelLabRecoveryPanel
          failure={failure}
          hasRecord={false}
          isRunning={false}
          isBackingOff={false}
          canRetry
          t={t}
          onRetry={onRetry}
          onManualEntry={onManualEntry}
          onExportReplay={onExportReplay}
          onBack={onBack}
        />,
      );
    });
    const json = JSON.stringify(renderer.toJSON());
    expect(json).toContain("nutritionLabelLab.recovery.circuitTitle");
    expect(json).not.toContain("nutritionLabelLab.recovery.captureTitle");
    expect(json).toContain("nutritionLabelLab.recovery.manualEntry");
    const buttons = renderer.root.findAllByType(Button);
    expect(buttons).toHaveLength(3);
    act(() => {
      buttons[0]!.props.onPress();
      buttons[1]!.props.onPress();
      buttons[2]!.props.onPress();
    });
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onManualEntry).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onExportReplay).not.toHaveBeenCalled();
    expect(JSON.stringify(renderer.toJSON())).not.toContain(
      "nutrition-label-recovery-diagnostic",
    );
    act(() => {
      renderer.root
        .findByProps({ testID: "nutrition-label-recovery-details-toggle" })
        .props.onPress();
    });
    const detailButtons = renderer.root.findAllByType(Button);
    expect(detailButtons).toHaveLength(4);
    act(() => {
      detailButtons[3]!.props.onPress();
    });
    expect(onExportReplay).toHaveBeenCalledTimes(1);
  });

  it("keeps capture quality warnings distinct with localized issue labels", () => {
    const failure = buildScanFailure(
      engineDiagnostic({
        category: "CAPTURE_QUALITY_WARNING",
        code: "capture_quality_gate",
        qualityIssues: ["clipped_glare", "contrast"],
      }),
    );
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <NutritionLabelLabRecoveryPanel
          failure={failure}
          hasRecord={false}
          isRunning={false}
          isBackingOff={false}
          canRetry
          t={t}
          onRetry={jest.fn()}
          onManualEntry={jest.fn()}
          onExportReplay={jest.fn()}
          onBack={jest.fn()}
        />,
      );
    });
    const json = JSON.stringify(renderer.toJSON());
    expect(json).toContain("nutritionLabelLab.recovery.captureTitle");
    expect(json).toContain("nutritionLabelLab.quality.clipped_glare");
    expect(json).toContain("nutritionLabelLab.quality.contrast");
  });
});

describe("results progressive disclosure", () => {
  const buildRecord = (unsupportedScripts: string[] = []) =>
    ({
      sessionId: "session-1",
      frameId: "frame-1",
      runId: "run-1",
      createdAt: 123,
      originalDimensions: { width: 640, height: 480 },
      region: { x: 89, y: 365, width: 461, height: 57 },
      stable: true,
      stabilizationReads: 2,
      cropRef: null,
      result: {
        engineVersion: "engine-1",
        rulesetVersion: "ruleset-1",
        fields: [],
        flags: [],
        qualityIssues: [],
        unsupportedScripts,
      },
    }) as unknown as NutritionLabSessionRecord;

  it("hides metadata, export utilities, and paths behind diagnostics disclosure", () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <NutritionLabelLabResults
          record={buildRecord(["arabic"])}
          conflicts={[]}
          reviewFields={[]}
          exportLocation="nutrition-label-export.zip"
          t={t}
          onSelectConflictOption={jest.fn()}
          onApplyReview={jest.fn(async () => undefined)}
          onExportBundle={jest.fn()}
          onCaptureAnother={jest.fn()}
        />,
      );
    });
    const initialJson = JSON.stringify(renderer.toJSON());
    expect(initialJson).toContain("nutritionLabelLab.unsupportedLanguage");
    expect(initialJson).toContain("nutritionLabelLab.captureAnotherFrame");
    expect(initialJson).not.toContain("nutritionLabelLab.scanMetadata");
    expect(initialJson).not.toContain("nutritionLabelLab.exportBundle");
    expect(initialJson).not.toContain("nutrition-label-export.zip");
    expect(renderer.root.findAllByType(Button)).toHaveLength(1);

    act(() => {
      renderer.root
        .findByProps({ testID: "nutrition-label-results-details-toggle" })
        .props.onPress();
    });
    const expandedJson = JSON.stringify(renderer.toJSON());
    expect(expandedJson).toContain("nutritionLabelLab.scanMetadata");
    expect(expandedJson).toContain("nutritionLabelLab.exportBundle");
    expect(expandedJson).toContain("nutrition-label-export.zip");
    const buttons = renderer.root.findAllByType(Button);
    expect(buttons).toHaveLength(2);
  });
});

describe("lab error boundary and loop immunity", () => {
  it("resets deterministically with bounded renders after a render crash", () => {
    const consoleSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    let shouldThrow = true;
    let renders = 0;
    let resetCalls = 0;
    const Child = () => {
      renders += 1;
      if (shouldThrow) throw new Error("surface crash");
      return <Text testID="recovered-child" />;
    };
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <NutritionLabelLabErrorBoundary
          resetKey={0}
          onReset={() => {
            resetCalls += 1;
            shouldThrow = false;
          }}
        >
          <Child />
        </NutritionLabelLabErrorBoundary>,
      );
    });
    expect(renderer.root.findByProps({ testID: "nutrition-label-error-boundary" })).toBeTruthy();
    const retry = renderer.root.findByProps({ testID: "nutrition-label-error-boundary-retry" });
    act(() => {
      retry.props.onPress();
    });
    expect(resetCalls).toBe(1);
    expect(renderer.root.findByProps({ testID: "recovered-child" })).toBeTruthy();
    expect(renders).toBeLessThanOrEqual(4);
    consoleSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it("keeps data loading effects stable when the translator identity changes", async () => {
    let renders = 0;
    const Harness = () => {
      const [tick] = useState(0);
      const translator = ((key: string) => `${key}:${tick}`) as LabTranslate;
      useNutritionLabelLabData({
        sessionId: "session-loop",
        t: translator,
      });
      renders += 1;
      return <Text testID="data-rendered">{String(renders)}</Text>;
    };
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(<Harness />);
      await flush();
    });
    await act(async () => {
      await flush();
    });
    expect(renderer.root.findByProps({ testID: "data-rendered" })).toBeTruthy();
    expect(renders).toBeLessThanOrEqual(5);
    expect(mockListRecords).toHaveBeenCalledTimes(1);
  });
});

describe("scan hook cancellation, taxonomy, and manual fallback", () => {
  const renderScanHook = (photo = "blob:photo") => {
    const latest: {
      scan?: ReturnType<typeof useNutritionLabelLabScan>;
      record?: NutritionLabSessionRecord;
      error?: string;
    } = {};
    const setRecord = (record: NutritionLabSessionRecord) => {
      latest.record = record;
    };
    const setError = (error: string) => {
      latest.error = error;
    };
    const Harness = () => {
      const scan = useNutritionLabelLabScan({
        photo,
        sessionId: "session-scan",
        language: "en",
        labMode: true,
        currentRecord: latest.record ?? null,
        setRecord,
        applyReconciliation: jest.fn(),
        setError,
        t,
      });
      latest.scan = scan;
      return null;
    };
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(<Harness />);
    });
    return { renderer, latest };
  };

const runEngineFaultScan = async () => {
  mockRunLab.mockRejectedValueOnce(
    new NutritionLabEngineFailure(
      engineDiagnostic({ code: "ocr_circuit_open", circuitOpen: true }),
    ),
  );
  const { latest } = renderScanHook();
  await act(async () => {
    await latest.scan?.runScan();
  });
  return latest;
};

  it("aborts the active run on unmount and ignores stale results", async () => {
    let resolveRun: ((record: NutritionLabSessionRecord) => void) | undefined;
    mockRunLab.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRun = resolve;
        }),
    );
    const { renderer, latest } = renderScanHook();
    act(() => {
      void latest.scan?.runScan();
    });
    await act(async () => {
      await flush();
    });
    expect(mockRunLab).toHaveBeenCalledTimes(1);
    const runId = (mockRunLab.mock.calls[0]?.[0] as { runId: string }).runId;
    act(() => {
      renderer.unmount();
    });
    expect(mockCancelLab).toHaveBeenCalledWith(runId);
    await act(async () => {
      resolveRun?.({
        sessionId: "session-scan",
        frameId: "frame",
        createdAt: 1,
        originalDimensions: { width: 1, height: 1 },
        region: { x: 0, y: 0, width: 1, height: 1 },
        stable: false,
        stabilizationReads: 0,
        cropRef: null,
        result: {},
      } as unknown as NutritionLabSessionRecord);
      await flush();
    });
    expect(latest.record).toBeUndefined();
  });

  it("aborts the active run on tab blur", async () => {
    mockRunLab.mockImplementationOnce(
      () =>
        new Promise(() => {
          // Keep the batch active until blur cancellation.
        }),
    );
    const { latest } = renderScanHook();
    act(() => {
      void latest.scan?.runScan();
    });
    await act(async () => {
      await flush();
    });
    expect(mockRunLab).toHaveBeenCalledTimes(1);
    const runId = (mockRunLab.mock.calls[0]?.[0] as { runId: string }).runId;
    act(() => {
      mockFocusCleanups.forEach((cleanup) => cleanup());
    });
    expect(mockCancelLab).toHaveBeenCalledWith(runId);
  });

  it("resets the engine before retrying an open circuit", async () => {
    mockRunLab
      .mockRejectedValueOnce(
        new NutritionLabEngineFailure(
          engineDiagnostic({ code: "ocr_circuit_open", circuitOpen: true }),
        ),
      )
      .mockImplementationOnce(async (...args: unknown[]) => ({
        sessionId: "session-scan",
        frameId: "frame",
        runId: (args[0] as { runId: string }).runId,
        createdAt: 1,
        originalDimensions: { width: 1, height: 1 },
        region: { x: 0, y: 0, width: 1, height: 1 },
        stable: true,
        stabilizationReads: 2,
        cropRef: null,
        result: { fields: [] },
      }) as unknown as NutritionLabSessionRecord);
    const { latest } = renderScanHook();
    await act(async () => {
      await latest.scan?.runScan();
    });
    expect(latest.scan?.failure?.diagnostic.circuitOpen).toBe(true);
    await act(async () => {
      await latest.scan?.runScan();
    });
    expect(mockResetLab).toHaveBeenCalledTimes(1);
    expect(mockRunLab).toHaveBeenCalledTimes(2);
    expect(latest.scan?.failure).toBeNull();
    expect(latest.record?.stable).toBe(true);
  });

  it("surfaces capture quality errors as quality warnings", async () => {
    mockRunLab.mockRejectedValueOnce(
      new NutritionLabCaptureQualityError("reframe", {
        issues: ["clipped_glare"],
        context: {
          sessionId: "session-scan",
          runId: "run-q",
          frameDimensions: { width: 640, height: 480 },
          cropBounds: { x: 89, y: 365, width: 461, height: 57 },
        },
      }),
    );
    const { latest } = renderScanHook();
    await act(async () => {
      await latest.scan?.runScan();
    });
    expect(latest.scan?.failure?.category).toBe("CAPTURE_QUALITY_WARNING");
    expect(latest.error).toBe("nutritionLabelLab.recovery.captureTitle");
  });

  it("surfaces engine faults with engine recovery as the primary failure", async () => {
    const latest = await runEngineFaultScan();
    expect(latest.scan?.failure?.category).toBe("OCR_ENGINE_FAILURE");
    expect(latest.scan?.failure?.diagnostic.circuitOpen).toBe(true);
    expect(latest.error).toBe("nutritionLabelLab.recovery.circuitTitle");
  });

  it("creates an editable manual record fallback after an engine fault", async () => {
    const latest = await runEngineFaultScan();
    await act(async () => {
      await latest.scan?.startManualEntry();
    });
    expect(latest.scan?.failure).toBeNull();
    expect(latest.record?.result.engineVersion).toBe("manual-entry");
    expect(latest.record?.result.fields.length).toBeGreaterThan(0);
    expect(mockSaveRecord).toHaveBeenCalledTimes(1);
  });

  it("keeps manual edits local when persistence fails", async () => {
    mockRunLab.mockRejectedValueOnce(new NutritionLabEngineFailure(engineDiagnostic()));
    mockSaveRecord.mockRejectedValueOnce(new Error("storage full"));
    const { latest } = renderScanHook();
    await act(async () => {
      await latest.scan?.runScan();
    });
    await act(async () => {
      await latest.scan?.startManualEntry();
    });
    expect(latest.record?.result.engineVersion).toBe("manual-entry");
    expect(latest.error).toBe("nutritionLabelLab.manualLocalOnly");
  });
});

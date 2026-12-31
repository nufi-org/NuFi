import React, { useEffect, useMemo, useState } from "react";
import TestRenderer, { act } from "react-test-renderer";
import { ModesContext } from "@/src/modes/context";
import { createDefaultModesState } from "@/src/modes/presets";
import { resolveModeTokens } from "@/src/modes/resolveMode";
import { useModesStore } from "@/src/modes/store";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useFoodsSearchPagination } from "../useFoodsScreenParts";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));

type ProbeState = {
  displayCount: number;
  searchTerm: string;
  density: string;
  targetSize: number;
  handleEndReached: () => void;
  setSearchTerm: (value: string) => void;
};

let probe: ProbeState | null = null;
const mockFetchNextPage = jest.fn().mockResolvedValue(undefined);

function PaginationProbe({ isRTL = false }: { isRTL?: boolean }) {
  const state = useModesStore((store) => store.state);
  const tokens = useMemo(
    () => resolveModeTokens(state, { isRTL, isDark: false }),
    [state, isRTL],
  );
  return (
    <ModesContext.Provider value={{ state, tokens, isRTL }}>
      <PaginationInner />
    </ModesContext.Provider>
  );
}

function PaginationInner() {
  const tokens = useModeTokens();
  const [searchTerm, setSearchTerm] = useState("apple");
  const { displayCount, handleEndReached } = useFoodsSearchPagination({
    filterSignature: "apple::",
    resultsLength: 60,
    hasNextPage: true,
    isFetchingNextPage: false,
    isPreSearchMode: false,
    fetchNextPage: mockFetchNextPage,
  });
  useEffect(() => {
    probe = {
      displayCount,
      searchTerm,
      density: tokens.density,
      targetSize: tokens.targetSize,
      handleEndReached,
      setSearchTerm,
    };
  }, [displayCount, searchTerm, tokens.density, tokens.targetSize, handleEndReached]);
  return null;
}

function requireProbe(): ProbeState {
  if (!probe) throw new Error("Pagination probe is not initialized");
  return probe;
}

async function flushPagination() {
  await act(async () => {
    jest.advanceTimersByTime(0);
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("foods search and pagination across mode switches", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    probe = null;
    mockFetchNextPage.mockClear();
    useModesStore.setState({
      state: createDefaultModesState("2026-01-01T00:00:00.000Z"),
      hydrated: true,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("preserves active search and display count during mode switches and dedupes fetches", async () => {
    let renderer: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(<PaginationProbe />);
    });
    expect(requireProbe().searchTerm).toBe("apple");
    expect(requireProbe().displayCount).toBe(20);

    act(() => {
      requireProbe().handleEndReached();
    });
    act(() => {
      useModesStore.getState().switchMode("fast");
      useModesStore.getState().switchMode("medical");
    });
    await flushPagination();
    expect(requireProbe().displayCount).toBe(40);
    expect(requireProbe().searchTerm).toBe("apple");
    expect(requireProbe().density).toBe("spacious");
    expect(requireProbe().targetSize).toBeGreaterThanOrEqual(44);
    expect(mockFetchNextPage).not.toHaveBeenCalled();

    act(() => {
      requireProbe().setSearchTerm("apple juice");
    });
    expect(requireProbe().searchTerm).toBe("apple juice");
    act(() => {
      useModesStore.getState().switchMode("precision");
    });
    expect(requireProbe().searchTerm).toBe("apple juice");
    expect(requireProbe().displayCount).toBe(40);

    act(() => {
      requireProbe().handleEndReached();
    });
    await flushPagination();
    expect(requireProbe().displayCount).toBe(60);
    expect(mockFetchNextPage).not.toHaveBeenCalled();

    act(() => {
      requireProbe().handleEndReached();
      requireProbe().handleEndReached();
    });
    await flushPagination();
    expect(mockFetchNextPage).toHaveBeenCalledTimes(1);
    expect(requireProbe().displayCount).toBe(80);

    act(() => {
      renderer!.unmount();
    });
    probe = null;
  });
});

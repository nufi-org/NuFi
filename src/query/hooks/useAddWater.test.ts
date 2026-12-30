import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { addWater } from "@/src/utils/services";
import { formatLocalDateKey } from "@/src/utils/nutritionSystem";
import useAddWater, { type ResponseType } from "./useAddWater";

const mockInvalidateQueries = jest.fn();
const mockSetQueryData = jest.fn();
const mockSyncUsageSignals = jest.fn();

jest.mock("@/src/store/nutritionSystemStore", () => ({
  useNutritionSystemStore: {
    getState: () => ({ syncUsageSignals: mockSyncUsageSignals }),
  },
}));

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: {
    invalidateQueries: (...args: unknown[]) => mockInvalidateQueries(...args),
    setQueryData: (...args: unknown[]) => mockSetQueryData(...args),
  },
}));

jest.mock("@/src/utils/services", () => ({
  addWater: jest.fn(),
}));

type HookResult = ReturnType<typeof useAddWater>;

const renderHookHarness = () => {
  let latest!: HookResult;
  const Harness = () => {
    latest = useAddWater();
    return null;
  };
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(Harness),
      ),
    );
  });
  return {
    get current() {
      return latest;
    },
    unmount: () => {
      act(() => {
        renderer.unmount();
      });
      queryClient.clear();
    },
  };
};

const makeResponse = (date: Date | string): ResponseType => ({
  date,
  daily_intakes: [],
  daily_total: 250,
});

describe("useAddWater", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockInvalidateQueries.mockResolvedValue(undefined);
  });

  it("adds numeric amounts and caches ISO-day responses", async () => {
    const result = makeResponse("2026-03-04");
    jest.mocked(addWater).mockResolvedValueOnce(result as never);
    const harness = renderHookHarness();
    try {
      let response: ResponseType | undefined;
      await act(async () => {
        response = await harness.current.mutateAsync(250);
      });
      expect(response).toEqual(result);
    } finally {
      harness.unmount();
    }

    expect(addWater).toHaveBeenCalledWith({
      amount: 250,
      date: expect.any(Date),
    });
    expect(mockSetQueryData).toHaveBeenCalledWith(["water", "2026-03-04"], result);
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ["water", "2026-03-04"],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ["water"] });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ["aiRecommendation"],
    });
    expect(mockSyncUsageSignals).toHaveBeenCalledTimes(1);
  });

  it("forwards option objects and falls back to the local day for non-ISO dates", async () => {
    const result = makeResponse("not-a-calendar-day");
    jest.mocked(addWater).mockResolvedValueOnce(result as never);
    const input = {
      amount: 400,
      date: new Date("2026-03-05T09:00:00.000Z"),
      consumedAt: "2026-03-05T09:00:00.000Z",
      timezone: "Asia/Riyadh",
      utcOffsetMinutes: 180,
    };
    const expectedDay = formatLocalDateKey(new Date());
    const harness = renderHookHarness();
    try {
      await act(async () => {
        await harness.current.mutateAsync(input);
      });
    } finally {
      harness.unmount();
    }

    expect(addWater).toHaveBeenCalledWith(input);
    expect(mockSetQueryData).toHaveBeenCalledWith(
      ["water", expectedDay],
      result,
    );
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ["water", expectedDay],
    });
  });
});

import { _queryClient } from "@/src/query/QueryProvider";
import { invalidateQueriesAfterMutation } from "../raceGuard";

describe("raceGuard query invalidation", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("invalidates every data query key without leaking rejections", async () => {
    const spy = jest
      .spyOn(_queryClient, "invalidateQueries")
      .mockResolvedValue(undefined);

    invalidateQueriesAfterMutation();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(spy).toHaveBeenCalledTimes(6);
    expect(spy.mock.calls.map(([options]) => options?.queryKey)).toEqual([
      ["meals"],
      ["summary"],
      ["water"],
      ["me"],
      ["food", "preSearch"],
      ["aiRecommendation"],
    ]);

    spy.mockRejectedValueOnce(new Error("query client unavailable"));
    invalidateQueriesAfterMutation();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(spy).toHaveBeenCalledTimes(12);
  });
});

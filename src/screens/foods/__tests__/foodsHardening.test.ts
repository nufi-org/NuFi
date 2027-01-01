import {
  buildDisplayedSearchRows,
  buildPreSearchRows,
  reuseFoodsListRows,
  type FoodsListRow,
} from "../foodsScreenLogic";
import i18next from "i18next";

const makeFood = (id: string) => ({
  id,
  name: `Food ${id}`,
  energy: 100,
  protein: 5,
  carbohydrate: 10,
  fat: 2,
  image: "",
});

describe("reuseFoodsListRows", () => {
  it("keeps prior row object identities when appending a new page", () => {
    const first = makeFood("a");
    const second = makeFood("b");
    const third = makeFood("c");
    const initial: FoodsListRow[] = [
      { type: "food", id: "a", food: first },
      { type: "food", id: "b", food: second },
    ];
    const next: FoodsListRow[] = [
      { type: "food", id: "a", food: first },
      { type: "food", id: "b", food: second },
      { type: "food", id: "c", food: third },
    ];

    const reused = reuseFoodsListRows(initial, next);
    expect(reused).toHaveLength(3);
    expect(reused[0]).toBe(initial[0]);
    expect(reused[1]).toBe(initial[1]);
    expect(reused[2]).toBe(next[2]);
  });
});

describe("source-deficient dishes in foods results", () => {
  const t = i18next.t;

  it("shows all pending-source dishes with other foods before search", () => {
    const rows = buildPreSearchRows({
      isPreSearchMode: true,
      evaluatedNow: new Date("2026-01-01T12:00:00.000Z"),
      language: "en",
      excludedCategoryIds: [],
      includeReviewDishes: true,
      t,
    });
    const dishes = rows.filter((row) => row.type === "dish");

    expect(dishes).toHaveLength(66);
    expect(rows.some((row) => row.id === "section-review-dishes")).toBe(true);
  });

  it("matches pending-source dishes by Arabic or English name during search", () => {
    const rows = buildDisplayedSearchRows({
      isPreSearchMode: false,
      results: [],
      displayCount: 0,
      searchTerm: "mansaf",
      language: "en",
      includeReviewDishes: true,
      t,
    });

    expect(rows.filter((row) => row.type === "dish")).toHaveLength(2);
    expect(rows.some((row) => row.id === "review-dish-46")).toBe(true);
    expect(rows.some((row) => row.id === "review-dish-527")).toBe(true);
  });

  it("keeps review dishes out of customization mode", () => {
    const rows = buildPreSearchRows({
      isPreSearchMode: true,
      evaluatedNow: new Date("2026-01-01T12:00:00.000Z"),
      language: "ar",
      excludedCategoryIds: [],
      includeReviewDishes: false,
      t,
    });

    expect(rows.some((row) => row.type === "dish")).toBe(false);
  });
});

describe("reuseFoodsListRows moved rows", () => {
  it("returns the previous array when nothing changed and replaces moved rows", () => {
    const first = makeFood("a");
    const second = makeFood("b");
    const initial: FoodsListRow[] = [
      { type: "food", id: "a", food: first },
      { type: "food", id: "b", food: second },
    ];
    const same = reuseFoodsListRows(initial, [
      { type: "food", id: "a", food: first },
      { type: "food", id: "b", food: second },
    ]);
    expect(same).toBe(initial);

    const reordered = reuseFoodsListRows(initial, [
      { type: "food", id: "b", food: second },
      { type: "food", id: "a", food: first },
    ]);
    expect(reordered[0]).toBe(initial[1]);
    expect(reordered[1]).toBe(initial[0]);
  });
});

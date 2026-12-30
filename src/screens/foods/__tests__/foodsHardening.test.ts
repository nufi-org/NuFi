import { reuseFoodsListRows, type FoodsListRow } from "../foodsScreenLogic";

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

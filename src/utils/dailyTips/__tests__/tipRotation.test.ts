import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveTipIndexOnAppEntry,
  resolveTipIndexOnDirectSelect,
  resolveTipIndexOnManualMove,
  shouldAdvanceOnForeground,
} from "../tipRotation";

test("first launch starts at tip 0 with userMoved false", () => {
  const res = resolveTipIndexOnAppEntry(null, 5);
  assert.deepEqual(res, {
    index: 0,
    nextState: { index: 0, userMoved: false },
  });
});

test("repeated re-entries without manual movement cycle cleanly 0->1->2->3->4->0", () => {
  let state = resolveTipIndexOnAppEntry(null, 5).nextState;
  const seen: number[] = [state.index];
  for (let i = 0; i < 5; i += 1) {
    const next = resolveTipIndexOnAppEntry(state, 5);
    state = next.nextState;
    seen.push(next.index);
  }
  assert.deepEqual(seen, [0, 1, 2, 3, 4, 0]);
});

test("manual navigation preserves selected tip on next return, then resumes auto-advance", () => {
  const moved = resolveTipIndexOnManualMove(0, 2, 5);
  assert.deepEqual(moved, {
    index: 2,
    nextState: { index: 2, userMoved: true },
  });

  // First return preserves user's chosen tip and clears the flag
  const firstReturn = resolveTipIndexOnAppEntry(moved.nextState, 5);
  assert.deepEqual(firstReturn, {
    index: 2,
    nextState: { index: 2, userMoved: false },
  });

  // Next untouched exit/return resumes advancing to tip 3
  const secondReturn = resolveTipIndexOnAppEntry(firstReturn.nextState, 5);
  assert.deepEqual(secondReturn, {
    index: 3,
    nextState: { index: 3, userMoved: false },
  });
});

test("handles wrap-around on manual previous and direct selection", () => {
  const prevFromStart = resolveTipIndexOnManualMove(0, -1, 5);
  assert.equal(prevFromStart.index, 4);
  assert.equal(prevFromStart.nextState.userMoved, true);

  const direct = resolveTipIndexOnDirectSelect(7, 5);
  assert.equal(direct.index, 2);
  assert.equal(direct.nextState.userMoved, true);
});

test("foreground advance ignores sub-second blips and handles real absences", () => {
  assert.equal(shouldAdvanceOnForeground(200), false);
  assert.equal(shouldAdvanceOnForeground(1000), true);
  assert.equal(shouldAdvanceOnForeground(15000), true);
});

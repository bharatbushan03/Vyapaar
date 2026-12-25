import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialScroll, scrollNavigation} from '../scrollNavigation.ts';

function track(offsets, extent=800) {
  let state = initialScroll;
  return offsets.map(y => {
    state = scrollNavigation(state, y, extent);
    return state.visible;
  });
}

test('slow scrolling accumulates movement without toggling on tiny reversals', () => {
  assert.deepEqual(track([0, 5, 11, 16, 20, 25, 30, 35, 39, 36, 38, 41, 32, 26, 23]),
    [true, true, true, true, true, true, true, false, false, false, false, false, false, false, true]);
});

test('swipes, short pages, overscroll and returning to the top', () => {
  assert.deepEqual(track([0, 520, 705, 835, 800, 798, 779, 780, 817, 10, -50]),
    [true, false, false, false, false, false, true, true, true, true, true]);
  assert.deepEqual(track([0, 45, 70, -20], 45), [true, true, true, true]);
  assert.equal(scrollNavigation({anchor:140, visible:false}, 80, 0).visible, true);
});

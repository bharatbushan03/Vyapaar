export type ScrollState = {anchor: number; visible: boolean};

export const initialScroll: ScrollState = {anchor:0, visible:true};

// Track travel from the last reversal, so slow drags count and small jitters don't.
export function scrollNavigation(state: ScrollState, offset: number, extent: number): ScrollState {
  const y = Math.max(0, Math.min(offset, extent));
  if (y <= 12 || extent < 48) return initialScroll;
  if (state.visible) {
    if (y - state.anchor >= 34) return {anchor:y, visible:false};
    if (y < state.anchor) return {anchor:y, visible:true};
  } else {
    if (state.anchor - y >= 18) return {anchor:y, visible:true};
    if (y > state.anchor) return {anchor:y, visible:false};
  }
  return state;
}

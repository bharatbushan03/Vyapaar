import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {AccessibilityInfo, Animated, Easing, type NativeScrollEvent, type NativeSyntheticEvent} from 'react-native';
import {initialScroll, scrollNavigation} from './scrollNavigation';

export function useReducedMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let active = true;
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active) setReduced(value);
    }).catch(() => {});
    return () => { active = false; listener.remove(); };
  }, []);
  return reduced;
}

export function useBottomBar(page: string, enabled: boolean) {
  const reduced = useReducedMotion();
  const state = useRef(initialScroll);
  const progress = useRef(new Animated.Value(1)).current;
  const [visible, setVisible] = useState(true);

  useLayoutEffect(() => {
    state.current = initialScroll;
    setVisible(true);
    progress.setValue(1);
    return () => progress.stopAnimation();
  }, [page, enabled, reduced, progress]);

  function beginDrag({nativeEvent}: NativeSyntheticEvent<NativeScrollEvent>) {
    state.current = {visible:state.current.visible, anchor:Math.max(0, nativeEvent.contentOffset.y)};
  }

  function onScroll({nativeEvent}: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!enabled || reduced) return;
    const {contentOffset, contentSize, layoutMeasurement} = nativeEvent;
    const last = state.current;
    const next = scrollNavigation(last, contentOffset.y, contentSize.height - layoutMeasurement.height);
    state.current = next;
    if (next.visible === last.visible) return;
    setVisible(next.visible);
    Animated.timing(progress, {
      toValue:next.visible ? 1 : 0, duration:next.visible ? 250 : 210,
      easing:Easing.out(Easing.cubic), useNativeDriver:true, isInteraction:false,
    }).start();
  }
  return {progress, visible, beginDrag, onScroll};
}

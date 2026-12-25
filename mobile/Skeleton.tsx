import React, {useEffect, useRef} from 'react';
import {Animated, Easing, StyleSheet, View, useWindowDimensions, type ViewStyle} from 'react-native';
import {useReducedMotion} from './motion';
import {styles as s} from './ui';

// A single non-interactive animation drives the whole placeholder, including grids.
function Pulse({label, children}: {label:string; children:React.ReactNode}) {
  const opacity = useRef(new Animated.Value(1)).current;
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) return;
    const fade = (toValue:number) => Animated.timing(opacity, {
      toValue, duration:780, easing:Easing.inOut(Easing.sin), useNativeDriver:true, isInteraction:false,
    });
    const loop = Animated.loop(Animated.sequence([fade(0.48), fade(1)]));
    loop.start();
    return () => { loop.stop(); opacity.setValue(1); };
  }, [opacity, reduced]);
  return <Animated.View accessible accessibilityRole="progressbar" accessibilityLabel={label}
    accessibilityState={{busy:true}} pointerEvents="none" style={{opacity, gap:14}}>
    {children}
  </Animated.View>;
}

function Block({width='100%', height=14, radius=8}: {
  width?:ViewStyle['width']; height?:number; radius?:number;
}) {
  return <View style={{width, height, borderRadius:radius, backgroundColor:'#DEE8E0'}}/>;
}

function Lines() {
  return <View style={{gap:10}}><Block width="72%" height={16}/><Block width="48%" height={12}/></View>;
}

export function CatalogSkeleton() {
  const {width, fontScale} = useWindowDimensions();
  const narrow = width < 320 || width / fontScale < 310;
  return <Pulse label="Loading products">
    <View style={s.row}><View style={s.fill}><Block height={48} radius={16}/></View><Block width={80} height={48} radius={16}/></View>
    <View style={s.inline}>{['15%','24%','21%','28%'].map(size =>
      <Block key={size} width={size as ViewStyle['width']} height={41} radius={22}/>)}</View>
    <View style={s.row}><Block width={104} height={22}/><Block width={82} height={18}/></View>
    <View style={[s.wrapRow, {justifyContent:'space-between', rowGap:14}]}>
      {[0,1,2,3].map(index => <View key={index} style={[k.card, narrow && {width:'100%'}]}>
        <View style={k.art}><Block width={78} height={78} radius={39}/></View>
        <View style={{padding:12, gap:14}}>
          <Lines/>
          <View style={s.row}><Block width="40%" height={19}/><Block width={39} height={39} radius={13}/></View>
        </View>
      </View>)}
    </View>
  </Pulse>;
}

export function RowsSkeleton({label, count=2, photo=false}: {label:string; count?:number; photo?:boolean}) {
  return <Pulse label={label}>
    {Array.from({length:count}, (_, i) => <View style={s.panel} key={i}>
      <View style={s.inline}>
        {photo && <Block width={60} height={60} radius={14}/>}
        <View style={s.fill}><Lines/></View>
        {!photo && <Block width="24%" height={26} radius={14}/>}
      </View>
      <Block height={12} width="88%"/>
      <Block height={12} width="56%"/>
    </View>)}
  </Pulse>;
}

export function ProfileSkeleton() {
  return <Pulse label="Loading your profile">
    <View style={[s.panel, s.inline, {minHeight:100, gap:13}]}>
      <Block width={54} height={54} radius={27}/>
      <View style={s.fill}><Lines/></View>
      <Block width={40} height={40} radius={20}/>
    </View>
  </Pulse>;
}

export function MapSkeleton() {
  return <View style={s.content}>
    <Pulse label="Loading pickup shops">
      <Block width="54%" height={30}/><Block width="72%"/>
      <Block height={180} radius={22}/>
      {[0,1,2].map(i => <View key={i} style={[s.panel, s.inline]}>
        <Block width={36} height={36} radius={18}/><View style={s.fill}><Lines/></View>
      </View>)}
    </Pulse>
  </View>;
}

const k = StyleSheet.create({
  card:{width:'48.4%', backgroundColor:'#fff', borderRadius:20, borderColor:'#E2E9DF', borderWidth:1, overflow:'hidden'},
  art:{height:116, backgroundColor:'#EEF3EC', alignItems:'center', justifyContent:'center'},
});

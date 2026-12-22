import React, { useMemo, useRef, useState } from 'react';
import { Animated, Image, Linking, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Shop } from './api';
import { shopLocation, type Point } from './shopLocations';
import { Button, Icon, IconButton, styles as s, green, ink, orange } from './ui';

const tileSize = 256;
const initialZoom = 12;
const tileHeaders = { 'User-Agent': 'Vyapaar/0.2 (Android; com.vyapaar.app)' };

// Normalized Web Mercator coordinates allow the same center at every zoom.
function project(point: Point) {
  const radians = point.latitude * Math.PI / 180;
  return {
    x: (point.longitude + 180) / 360,
    y: (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2,
  };
}

function StreetMap({ shops, selected, onSelect }: {
  shops: Shop[]; selected: Shop; onSelect: (shop: Shop) => void;
}) {
  const [size, setSize] = useState({width:0, height:0});
  const [zoom, setZoom] = useState(initialZoom);
  const [offset, setOffset] = useState({x:0, y:0});
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const drag = useRef(new Animated.ValueXY()).current;
  const center = shopLocation(selected) ?? shops.map(shopLocation).find(Boolean);
  const world = tileSize * 2 ** zoom;
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) + Math.abs(g.dy) > 9,
    onPanResponderMove: (_, g) => drag.setValue({x:g.dx, y:g.dy}),
    onPanResponderTerminate: () => drag.setValue({x:0, y:0}),
    onPanResponderRelease: (_, g) => {
      drag.setValue({x:0, y:0});
      setOffset(prev => ({x:prev.x - g.dx / world, y:prev.y - g.dy / world}));
      setFailed(false);
    },
  }), [drag, world]);
  function reset() {
    setZoom(initialZoom);
    setOffset({x:0, y:0});
    setFailed(false);
  }
  if (!center) return <Text style={s.notice}>Choose a shop below. Pickup coordinates are pending.</Text>;
  const origin = project(center);
  const left = Math.round(Math.max(0, Math.min(world - size.width, (origin.x + offset.x) * world - size.width / 2)));
  const top = Math.round(Math.max(0, Math.min(world - size.height, (origin.y + offset.y) * world - size.height / 2)));
  const tiles = [];
  for (let x = Math.floor(left / tileSize); size.width > 0 && x * tileSize < left + size.width; x++) {
    for (let y = Math.floor(top / tileSize); y * tileSize < top + size.height; y++) {
      const uri = `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`;
      tiles.push(<Image key={uri + retry} source={{ uri, headers:tileHeaders }} fadeDuration={120}
        style={{ position:'absolute', left:x * tileSize - left, top:y * tileSize - top, width:tileSize, height:tileSize }}
        onError={() => setFailed(true)} />);
    }
  }
  return <View style={m.map} onLayout={({nativeEvent}) => setSize(nativeEvent.layout)} {...pan.panHandlers}>
    <Animated.View style={[StyleSheet.absoluteFill, {transform:drag.getTranslateTransform()}]}>
      {tiles}
      {shops.map((shop, index) => {
      const location = shopLocation(shop);
      if (!location) return null;
      const point = project(location);
      const current = shop.id === selected.id;
      return <Pressable key={shop.id} accessibilityRole="button" accessibilityLabel={'Map pin for ' + shop.name}
        accessibilityState={{selected:current}} onPress={() => onSelect(shop)}
        style={[m.pin, { left:point.x * world - left - 21, top:point.y * world - top - 42 }, current && m.chosenPin]}>
        <Text style={[m.pinText, current && {color:ink}]}>{index + 1}</Text>
      </Pressable>;
      })}
    </Animated.View>
    <View style={m.zoom}>
      <IconButton name="plus" label="Zoom in" disabled={zoom >= 17} onPress={() => setZoom(zoom + 1)} />
      <IconButton name="minus" label="Zoom out" disabled={zoom <= 4} onPress={() => setZoom(zoom - 1)} />
      <IconButton name="center" label="Recenter map" onPress={reset} />
    </View>
    {failed && <Pressable style={m.retry} accessibilityRole="button" onPress={() => { setRetry(retry + 1); setFailed(false); }}>
      <Text style={s.label}>Retry map tiles</Text>
    </Pressable>}
    <Text style={m.credit} accessibilityRole="link" onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright')}>
      © OpenStreetMap contributors
    </Text>
  </View>;
}

export function ShopMap({ shops, shopId, availability, onChoose }: {
  shops: Shop[]; shopId?: number; availability: Record<number, number>; onChoose: (id: number) => void;
}) {
  const [id, setId] = useState(shopId);
  const selected = shops.find(shop => shop.id === id) ?? shops[0];
  if (!selected) return <Text style={s.notice}>No pickup shops available.</Text>;
  const location = shopLocation(selected);
  return <View style={m.page}>
    <Text style={s.title}>Choose a shop</Text>
    <StreetMap key={selected.id} shops={shops} selected={selected} onSelect={shop => setId(shop.id)} />
    {shops.some(shop => shopLocation(shop)?.sample) && <Text style={m.note}>Sample pins in Jammu · Confirm the address before pickup.</Text>}
    <ScrollView style={m.list} contentContainerStyle={{gap:8}}>
      {shops.map((shop, index) => {
        const active = shop.id === selected.id;
        const point = shopLocation(shop);
        return <Pressable key={shop.id} accessibilityRole="radio" accessibilityState={{checked:active}}
          onPress={() => setId(shop.id)} style={[m.shop, active && m.chosenShop]}>
          <View style={[m.number, active && {backgroundColor:orange}]}><Text style={s.label}>{index + 1}</Text></View>
          <View style={s.fill}>
            <Text style={s.label}>{shop.name}</Text>
            <Text style={s.muted}>{point?.address || shop.city}{!point ? ' · Pin pending' : ''}
              {availability[shop.id] !== undefined && (availability[shop.id] ? ' · ' + availability[shop.id] + ' in stock' : ' · No items in stock')}
            </Text>
          </View>
          {active && <Icon name="done" />}
        </Pressable>;
      })}
    </ScrollView>
    {location && !location.sample && <Button secondary icon="directions" label="Directions"
      onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${location.latitude},${location.longitude}`)} />}
    <Button label={'Shop at ' + selected.name} onPress={() => onChoose(selected.id)} icon="store" />
  </View>;
}

const m = StyleSheet.create({
  page: { flex:1, paddingHorizontal:18, paddingVertical:12, gap:10 },
  map: { flex:1.4, minHeight:148, overflow:'hidden', borderRadius:22, backgroundColor:'#E1E9DF' },
  pin: { position:'absolute', width:42, height:42, borderRadius:21, borderBottomLeftRadius:4, backgroundColor:green,
    alignItems:'center', justifyContent:'center', transform:[{rotate:'-45deg'}], borderWidth:3, borderColor:'#fff', elevation:5 },
  chosenPin: { backgroundColor:orange, zIndex:1 },
  pinText: { fontSize:18, fontWeight:'900', color:'#fff', transform:[{rotate:'45deg'}] },
  zoom: { position:'absolute', right:8, top:8, gap:4, zIndex:2 },
  credit: { position:'absolute', bottom:0, right:0, padding:3, fontSize:11, backgroundColor:'#FFFFFFED', color:green },
  retry: { position:'absolute', bottom:24, left:12, backgroundColor:'white', borderRadius:12, padding:12 },
  list: { flex:1, flexGrow:1 },
  note: { color:'#765324', fontSize:12 },
  shop: { flexDirection:'row', alignItems:'center', gap:12, padding:13, borderRadius:16, backgroundColor:'white', borderWidth:1, borderColor:'#DFE8E0' },
  chosenShop: { borderColor:green, backgroundColor:'#EEF8F0' },
  number: { height:35, width:35, borderRadius:18, alignItems:'center', justifyContent:'center', backgroundColor:'#ECF1E9' },
});

import React, {useMemo, useRef, useState} from 'react';
import {Animated, Image, Modal, PanResponder, Pressable, StyleSheet, Text, View} from 'react-native';
import {assistant} from './Assistant';
import {Button, Icon, IconButton, styles as s} from './ui';
import {pointToWorld, worldToPoint} from './mapCoordinates';
import type {Point} from './shopLocations';

export type ShopAddress = Point & {address: string; city: string};

const tileSize = 256;
const tileHeaders = {'User-Agent': 'Vyapaar/0.2 (Android; com.vyapaar.app)'};

async function addressFor(point: Point): Promise<{address: string; city: string}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const query = new URLSearchParams({
      format: 'jsonv2', lat: String(point.latitude), lon: String(point.longitude),
      zoom: '18', addressdetails: '1',
    });
    const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${query}`, {
      headers: {'Accept-Language': 'en', 'User-Agent': 'Vyapaar/0.2 (Android; com.vyapaar.app)'},
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Could not look up this map location. Try again.');
    const result: unknown = await response.json();
    if (!result || typeof result !== 'object') throw new Error('No address was found for this map location.');
    const data = result as {display_name?: unknown; address?: Record<string, unknown>};
    const parts = data.address;
    const city = parts && [parts.city, parts.town, parts.village, parts.municipality,
      parts.county, parts.state_district, parts.suburb].find(value => typeof value === 'string' && value.trim().length >= 2);
    const address = typeof data.display_name === 'string' ? data.display_name.trim().slice(0, 300) : '';
    if (typeof city !== 'string' || address.length < 5) {
      throw new Error('Could not identify a city or village here. Move the pin and try again.');
    }
    return {city: city.trim().slice(0, 100), address};
  } finally {
    clearTimeout(timeout);
  }
}

function SelectableMap({point, onChange, zoom, onZoom}: {
  point: Point; onChange: (point: Point) => void; zoom: number; onZoom: (zoom: number) => void;
}) {
  const [size, setSize] = useState({width: 0, height: 0});
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const drag = useRef(new Animated.ValueXY()).current;
  const world = tileSize * 2 ** zoom;
  const center = pointToWorld(point, world);
  const left = center.x - size.width / 2;
  const top = center.y - size.height / 2;
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) + Math.abs(gesture.dy) > 8,
    onPanResponderMove: (_, gesture) => drag.setValue({x: gesture.dx, y: gesture.dy}),
    onPanResponderRelease: (_, gesture) => {
      drag.setValue({x: 0, y: 0});
      onChange(worldToPoint(center.x - gesture.dx, center.y - gesture.dy, world));
    },
    onPanResponderTerminate: () => drag.setValue({x: 0, y: 0}),
  }), [center.x, center.y, drag, onChange, world]);
  const tiles = [];
  const count = 2 ** zoom;
  for (let x = Math.floor(left / tileSize); size.width > 0 && x * tileSize < left + size.width; x++) {
    for (let y = Math.max(0, Math.floor(top / tileSize)); y * tileSize < top + size.height && y < count; y++) {
      const wrappedX = ((x % count) + count) % count;
      const uri = `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${y}.png`;
      tiles.push(<Image key={uri + retry} source={{uri, headers: tileHeaders}} fadeDuration={100}
        onError={() => setFailed(true)}
        style={{position: 'absolute', left: x * tileSize - left, top: y * tileSize - top, width: tileSize, height: tileSize}} />);
    }
  }
  return <View style={picker.map} onLayout={({nativeEvent}) => setSize(nativeEvent.layout)} {...pan.panHandlers}>
    <Animated.View style={[StyleSheet.absoluteFill, {transform: drag.getTranslateTransform()}]}>{tiles}</Animated.View>
    <View pointerEvents="none" style={picker.crosshair}>
      <View style={picker.pin}><Icon name="pin" size={25} color="#fff"/></View>
      <View style={picker.pinShadow}/>
    </View>
    <View style={picker.zoom}>
      <IconButton name="plus" label="Zoom in" disabled={zoom >= 18} onPress={() => onZoom(zoom + 1)} />
      <IconButton name="minus" label="Zoom out" disabled={zoom <= 4} onPress={() => onZoom(zoom - 1)} />
    </View>
    {failed && <Pressable accessibilityRole="button" onPress={() => {setRetry(retry + 1); setFailed(false);}}
      style={picker.retry}><Text style={s.label}>Map tiles unavailable · Retry</Text></Pressable>}
    <Text style={picker.credit}>© OpenStreetMap contributors</Text>
  </View>;
}

export function ShopLocationPicker({value, disabled, onChange}: {
  value?: ShopAddress; disabled?: boolean; onChange: (location: ShopAddress) => void;
}) {
  const [open, setOpen] = useState(false);
  const [point, setPoint] = useState<Point>();
  const [zoom, setZoom] = useState(16);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const busy = disabled || working;

  async function begin(useCurrent = false) {
    setWorking(true);
    setError('');
    try {
      const current = !useCurrent && value ? value : await assistant.locate();
      setPoint({latitude: current.latitude, longitude: current.longitude});
      setOpen(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not get your location.');
    } finally {
      setWorking(false);
    }
  }

  async function confirm() {
    if (!point) return;
    setWorking(true);
    setError('');
    try {
      const address = await addressFor(point);
      onChange({...point, ...address});
      setOpen(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not look up this map location.');
    } finally {
      setWorking(false);
    }
  }

  return <>
    <View style={s.field}>
      <Text style={s.label}>Shop location</Text>
      <Text style={s.muted}>Choose the shop on the map. Its city and address will be filled from the pin.</Text>
      <Button secondary icon="map" label={working ? 'Getting location…' : value ? 'Adjust location on map' : 'Choose location on map'}
        disabled={busy} onPress={() => void begin()} />
      {value && <View style={s.panel}>
        <View style={s.inline}><Icon name="pin"/><Text style={s.subtitle}>{value.city}</Text></View>
        <Text style={s.muted}>{value.address}</Text>
      </View>}
      {!!error && !open && <Text style={s.error}>{error}</Text>}
    </View>
    <Modal visible={open} animationType="slide" onRequestClose={() => {if (!working) setOpen(false);}}>
      <View style={picker.page}>
        <Text style={s.title}>Place your shop pin</Text>
        <Text style={s.muted}>Drag the map until the pin is over your shop entrance.</Text>
        {point && <SelectableMap point={point} onChange={setPoint} zoom={zoom} onZoom={setZoom}/>}
        <Text style={s.muted}>The map pin is converted to your shop address using OpenStreetMap.</Text>
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        <Button icon="center" secondary label="Use my current location" disabled={busy} onPress={() => void begin(true)} />
        <Button label={working ? 'Finding address…' : 'Confirm shop location'} disabled={busy || !point} onPress={() => void confirm()} />
        <Pressable accessibilityRole="button" disabled={working} onPress={() => setOpen(false)} style={picker.cancel}>
          <Text style={s.label}>Cancel</Text>
        </Pressable>
      </View>
    </Modal>
  </>;
}

const picker = StyleSheet.create({
  page: {flex: 1, padding: 18, paddingTop: 28, gap: 14, backgroundColor: '#FAFBF7'},
  map: {flex: 1, minHeight: 240, overflow: 'hidden', borderRadius: 20, backgroundColor: '#E1E9DF'},
  crosshair: {position: 'absolute', left: '50%', top: '50%', alignItems: 'center', marginLeft: -20, marginTop: -42},
  pin: {width: 40, height: 40, borderRadius: 22, borderBottomLeftRadius: 5, backgroundColor: '#10543F',
    alignItems: 'center', justifyContent: 'center', borderColor: '#fff', borderWidth: 3, elevation: 6},
  pinShadow: {height: 5, width: 5, borderRadius: 3, backgroundColor: '#152E25', marginTop: 2},
  zoom: {position: 'absolute', right: 8, top: 8, gap: 5},
  retry: {position: 'absolute', left: 8, bottom: 8, padding: 10, borderRadius: 12, backgroundColor: '#fff'},
  credit: {position: 'absolute', bottom: 0, right: 0, padding: 3, backgroundColor: '#FFFFFFED', color: '#10543F', fontSize: 11},
  cancel: {alignSelf: 'center', justifyContent: 'center', minHeight: 42, paddingHorizontal: 20},
});

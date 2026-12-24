import React, {useEffect, useRef, useState} from 'react';
import {Linking, Switch, Text, View} from 'react-native';
import {assistant, useVoice} from './Assistant';
import {api, errorMessage, Shop} from './api';
import {Button, Field, Icon, styles as s, green} from './ui';
import {matchingPickups, readyMatches, type PendingPickup, shoppingCommand} from './voiceCommands';
import {fill, Language, phrases} from './voiceLanguage';
import type {Point} from './shopLocations';

export function PickupPin({shop, token, saved}: {shop: Shop; token: string; saved: (point: Point) => void}) {
  const [open, setOpen] = useState(false);
  const [latitude, setLatitude] = useState(String(shop.latitude ?? ''));
  const [longitude, setLongitude] = useState(String(shop.longitude ?? ''));
  const [accuracy, setAccuracy] = useState<number>();
  const [working, setWorking] = useState(false);
  const [warning, setWarning] = useState('');
  const exists = shop.latitude != null && shop.longitude != null;
  const point = {latitude:Number(latitude), longitude:Number(longitude)};
  const valid = latitude.trim() && longitude.trim() && Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180;

  async function update(publish: boolean) {
    setWorking(true); setWarning('');
    try {
      if (publish) {
        const result = await api<Point>('/shops/' + shop.id + '/pickup-location',
          {method:'PUT', body:JSON.stringify(point)}, token);
        saved(result); setOpen(false);
      } else {
        const fix = await assistant.locate();
        setLatitude(String(fix.latitude)); setLongitude(String(fix.longitude)); setAccuracy(fix.accuracy);
      }
    } catch (failure) { setWarning(errorMessage(failure)); }
    finally { setWorking(false); }
  }

  return <View style={s.panel}>
    <View style={s.inline}><Icon name="pin" /><Text style={s.subtitle}>{exists ? 'Pickup pin saved' : 'Set your pickup pin'}</Text></View>
    {!exists && <Text style={s.muted}>Add your shop to nearby voice searches and give customers directions.</Text>}
    {!open ? <Button secondary label={exists ? 'Review pickup pin' : 'Set pickup location'} onPress={() => setOpen(true)}/> : <>
      <Text style={s.muted}>The pin is public when your shop is listed. Use your current location only at the shop entrance, or enter coordinates.</Text>
      <Button secondary icon="center" label="Use current location" disabled={working} onPress={() => void update(false)} />
      {accuracy !== undefined && <Text style={s.notice}>Estimated accuracy ±{Math.ceil(accuracy)} m. Check the pin before publishing.</Text>}
      <Field label="Latitude" value={latitude} editable={!working} onChangeText={setLatitude} />
      <Field label="Longitude" value={longitude} editable={!working} onChangeText={setLongitude} />
      {!!valid && <Button secondary label="Preview in Maps" onPress={() => void Linking.openURL(
        `https://www.google.com/maps/search/?api=1&query=${point.latitude},${point.longitude}`)} />}
      {!!warning && <Text style={s.error}>{warning}</Text>}
      <Button label={working ? 'Please wait…' : 'Confirm shop pin'} disabled={!valid || working} onPress={() => void update(true)} />
      <Button secondary label="Cancel" disabled={working} onPress={() => setOpen(false)} />
    </>}
  </View>;
}

export function ShopAssistant({token, shopId, audio, setAudio, onReady}: {
  token: string; shopId: number; audio: boolean; setAudio: (value: boolean) => void; onReady: () => void;
}) {
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingPickup>();
  const request = useRef<AbortController | null>(null);
  const [language, setLanguage] = useState<Language>();
  const voice = useVoice(token, pending ? language : undefined, (phrase, detected) => void handle(phrase, detected));
  const copy = phrases[language ?? 'en-IN'];
  useEffect(() => () => request.current?.abort(), []);

  async function handle(phrase: string, detected?: Language) {
    if (request.current || !phrase.trim()) return;
    const locale = detected ?? (pending ? language : undefined) ?? 'en-IN';
    setLanguage(locale);
    const t = phrases[locale];
    voice.stop(); setBusy(true); setText('');
    const controller = new AbortController();
    request.current = controller;
    const {signal} = controller;
    function tell(message: string, reply = false) {
      if (signal.aborted) return;
      setPrompt(message);
      void voice.say(message, reply && !!detected, locale);
    }
    try {
      if (pending) {
        const action = shoppingCommand(phrase, 'confirm', false);
        if (action === 'skip') { setPending(undefined); tell(t.unchanged); return; }
        if (action !== 'add') { tell(t.confirm, true); return; }
        await api('/orders/' + pending.id + '/status?shop_id=' + shopId,
          {method:'PATCH', body:JSON.stringify({status:'ready'}), signal}, token);
        if (!signal.aborted) {
          setPending(undefined);
          onReady();
          tell(pending.customer_name + ' · ' + t.ready);
        }
        return;
      }
      const orders = await api<PendingPickup[]>('/pickup/updates', {signal}, token);
      if (signal.aborted) return;
      let matches = readyMatches(phrase, orders, shopId);
      if (!matches.length && /[\u0900-\u0d7f]/.test(phrase)) {
        const result = await api<{name:string | null}>('/assistant/ready-name',
          {method:'POST', signal, body:JSON.stringify({text:phrase})}, token);
        if (signal.aborted) return;
        if (result.name) matches = matchingPickups(result.name, orders, shopId);
      }
      if (matches.length !== 1) {
        tell(t.identify);
        return;
      }
      const order = matches[0];
      setPending(order);
      tell(fill(t.notify, {name:order.customer_name, items:order.items}), true);
    } catch (failure) {
      if (!signal.aborted) {
        setPending(undefined);
        setPrompt(locale === 'en-IN' ? errorMessage(failure) : t.retry);
        void voice.say(t.retry, false, locale);
      }
    } finally {
      if (!signal.aborted) { setBusy(false); request.current = null; }
    }
  }

  return <View style={[s.panel,{backgroundColor:'#EAF6EB'}]}>
    <View style={s.row}>
      <Text style={s.label}>Read new pickups aloud</Text>
      <Switch accessibilityLabel="Read new pickups aloud" value={audio} onValueChange={setAudio} trackColor={{true:green}} />
    </View>
    {!pending && <Text style={s.muted}>Say “Priya’s order is ready, notify her”.</Text>}
    {!!prompt && <Text style={s.label} accessibilityLiveRegion="polite">{prompt}</Text>}
    {pending && <>
      <Text style={s.muted}>{copy.code} · {pending.id.slice(0,12).toUpperCase()}</Text>
      <View style={s.wrapRow}>
        <Button label={copy.yes} disabled={busy} onPress={() => void handle(copy.yes)} />
        <Button secondary label={copy.no} disabled={busy} onPress={() => void handle(copy.no)} />
      </View>
    </>}
    <View style={s.wrapRow}>
      <Button icon="mic" disabled={busy} label={busy || voice.transcribing ? copy.thinking : voice.listening ? copy.listening : copy.mic}
        onPress={() => voice.listening ? voice.stop() : void voice.listen()} />
      <Button secondary label={typing ? 'Hide input' : 'Type'} onPress={() => setTyping(!typing)} />
    </View>
    {!!voice.error && <Text style={s.muted}>{voice.error}</Text>}
    {typing && <>
      <Field label="Type a pickup update" value={text} onChangeText={setText} maxLength={180} editable={!busy}
        onFocus={voice.stop} onSubmitEditing={() => void handle(text)} returnKeyType="send" />
      {!!text.trim() && <Button disabled={busy} label="Check update" onPress={() => void handle(text)} />}
    </>}
  </View>;
}

import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Image, Pressable, StyleSheet, Text, View} from 'react-native';
import {api, ApiError, CatalogProduct, errorMessage, rupees, Shop} from './api';
import {assistant, useVoice} from './Assistant';
import {productPicture} from './catalog';
import {catalogOffer, missingSearchRoute, type Offer} from './productSearch';
import type {Basket} from './Products';
import {shoppingCommand} from './voiceCommands';
import {fill, Language, phrases} from './voiceLanguage';
import {Button, Field, green, Icon, IconButton, styles as s} from './ui';

export type {Offer} from './productSearch';
type Props = {
  token: string; shop?: Shop; basket: Basket; onAdd: (offer: Offer) => void;
  language?: Language; onLanguage: (language: Language) => void;
  onCheckout: () => void; onClose: () => void; onExpired: () => void;
};

export function VoiceShop({token, shop, basket, onAdd, onCheckout, onClose, onExpired, language, onLanguage}: Props) {
  const copy = phrases[language ?? 'en-IN'];
  const [offer, setOffer] = useState<Offer>();
  const [request, setRequest] = useState('');
  const [heard, setHeard] = useState('');
  const [message, setMessage] = useState(copy.intro);
  const [working, setWorking] = useState('');
  const search = useRef<AbortController | null>(null);
  const items = Object.entries(basket).filter(([, amount]) => amount > 0);
  const hasBasket = items.length > 0;
  const voice = useVoice(token, language, (text, locale) => {
    onLanguage(locale);
    void respond(text, locale);
  }, onExpired);
  useEffect(() => () => search.current?.abort(), []);

  async function respond(raw: string, detected?: Language) {
    const text = raw.trim();
    if (!text || search.current) return;
    const locale = language ?? detected ?? 'en-IN';
    const t = phrases[locale];
    function ask(body: string, followUp = true) {
      setMessage(body);
      if (detected || language) void voice.say(body, !!detected && followUp, locale);
    }
    voice.stop();
    setHeard(text);
    setRequest('');
    const command = shoppingCommand(text, offer ? 'confirm' : hasBasket ? 'more' : 'search', hasBasket);
    if (command === 'add' && offer) {
      setOffer(undefined);
      onAdd(offer);
      ask(fill(t.added, {item:offer.product.name}) + ' ' + t.more);
      return;
    }
    if (command === 'skip') {
      setOffer(undefined);
      ask(t.skipped + ' ' + (hasBasket ? t.more : t.intro));
      return;
    }
    if (command === 'clarify') { ask(t.clarify); return; }
    if (command === 'checkout') { onCheckout(); return; }
    if (command === 'prompt') { ask(t.intro); return; }
    const controller = new AbortController();
    search.current = controller;
    const {signal} = controller;
    setWorking(t.thinking);
    try {
      const {latitude, longitude} = await assistant.locate();
      if (signal.aborted) return;
      if (hasBasket && !shop) throw new Error('Check the shop in your basket and try again.');
      const basketShop = hasBasket ? shop?.id : undefined;
      let result: Offer | undefined;
      try {
        result = await api<Offer>('/assistant/search', {method:'POST', signal, body: JSON.stringify({
          text, latitude, longitude, shop_id:basketShop,
          basket:items.map(([id, quantity]) => ({product_id:Number(id), quantity})),
        })}, token);
      } catch (failure) {
        if (signal.aborted || !(failure instanceof ApiError) || !missingSearchRoute(failure.status, failure.message)) throw failure;
        // Older servers have no authenticated assistant route. Validate the session before suggesting items.
        const account = await api<{role:string}>('/auth/me', {signal}, token);
        if (account.role !== 'customer') { onExpired(); return; }
        const shops = await api<Shop[]>('/storefront/shops', {signal});
        result = await catalogOffer(text, {latitude, longitude}, shops, basket, basketShop,
          id => api<CatalogProduct[]>(`/storefront/shops/${id}/products`, {signal}));
      }
      if (signal.aborted) return;
      if (!result) { ask(t.missing); return; }
      const {product, quantity} = result;
      if (items.length >= 25 && !basket[product.id]) throw new Error('Your basket holds 25 different items. Review it to continue.');
      setOffer(result);
      const amount = quantity === 1 ? product.name : `${quantity} × ${product.name}`;
      ask(fill(t.offer, {shop:result.shop_name, item:amount, price:rupees(quantity * product.price)}));
    } catch (failure) {
      if (signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) { onExpired(); return; }
      const noStock = failure instanceof ApiError && failure.status === 404 && failure.message.startsWith('No in-stock');
      if (noStock) ask(t.missing);
      else {
        // Keep diagnostic text local. Only send our localized prompt to speech synthesis.
        const detail = errorMessage(failure);
        setMessage(locale === 'en-IN' && detail !== 'Not Found' ? detail : t.retry);
        if (detected || language) void voice.say(t.retry, false, locale);
      }
    } finally {
      if (!signal.aborted) { search.current = null; setWorking(''); }
    }
  }

  return <>
    <View style={s.row}>
      <Text style={s.title}>Voice shopping</Text>
      <IconButton name="close" label="Close voice shopping" onPress={onClose}/>
    </View>
    <View style={s.inline}>
      <Icon name="pin" size={17} /><Text style={[s.muted,s.fill]}>{hasBasket ? 'Adding to your basket at ' + (shop?.name ?? 'your shop') : 'Checking pickup shops for available items'}</Text>
    </View>
    {!!heard && <Text style={v.heard} numberOfLines={3}>{heard}</Text>}
    <View style={v.prompt}>
      <View style={s.inline}><Icon name="sparkles" size={17} /><Text style={s.label}>Vyapaar · {language ? copy.name : 'Auto language'}</Text></View>
      {!!working && <ActivityIndicator color={green}/>}
      <Text style={s.subtitle} accessibilityLiveRegion="polite">{working || message}</Text>
      {offer && <>
        <View style={s.row}>
          <Image style={{width:58, height:58}} source={productPicture(offer.product)} />
          <View style={s.fill}>
            <Text style={s.label}>{offer.product.brand} {offer.product.name}</Text>
            <Text style={s.muted}>{offer.product.unit} · {rupees(offer.product.price)} each</Text>
            <Text style={s.muted}>{offer.distance_km === null ? 'Distance unknown · Check the pickup location before ordering' :
              offer.distance_km < 0.05 ? 'Within 50 m' :
              'About ' + (offer.distance_km < 1 ? Math.round(offer.distance_km * 1000) + ' m' : offer.distance_km.toFixed(1) + ' km') + ' away'}</Text>
          </View>
        </View>
        <View style={s.wrapRow}>
          <Button label={copy.yes} icon="plus" onPress={() => void respond(copy.yes)}/>
          <Button secondary label={copy.no} onPress={() => void respond(copy.no)}/>
        </View>
      </>}
      {!offer && !working && !hasBasket && !language && <Text style={s.muted}>Try “I need to buy soap” or “मुझे साबुन चाहिए”.</Text>}
      {!offer && hasBasket && !working && <Button label={copy.done + ' · ' + copy.checkout} icon="basket" onPress={() => void respond(copy.done)} />}
    </View>
    <Pressable style={[v.mic, voice.listening && v.listening, !!working && s.disabled]} accessibilityRole="button"
      disabled={!!working} accessibilityLabel={voice.listening ? 'Stop listening' : 'Speak to shop'}
      onPress={() => voice.listening ? voice.stop() : void voice.listen()}>
      <Icon name={voice.listening ? 'close' : 'mic'} size={32} color="#fff" />
    </Pressable>
    <Text style={[s.label,{textAlign:'center'}]}>{voice.transcribing ? copy.thinking : voice.listening ? copy.listening : copy.mic}</Text>
    {!!voice.error && <Text style={s.notice}>{voice.error}</Text>}
    <Field label="Or type a reply" placeholder={offer ? 'Yes or no' : 'What do you need?'} returnKeyType="send"
      editable={!working} value={request} maxLength={250} onFocus={voice.stop} onChangeText={setRequest}
      onSubmitEditing={() => void respond(request)} />
    {!!request.trim() && <Button label="Send reply" onPress={() => void respond(request)} disabled={!!working} />}
    <Text style={s.muted}>Gnani AI processes speech and detects your language. The mic reopens after spoken questions. Gemini may interpret product requests. You choose payment and place the order.</Text>
  </>;
}

const v = StyleSheet.create({
  prompt:{backgroundColor:'#E6F3E9', borderRadius:20, padding:17, gap:12},
  heard:{alignSelf:'flex-end', maxWidth:'85%', color:'white', backgroundColor:green, borderRadius:18, paddingHorizontal:16, paddingVertical:10},
  mic:{alignSelf:'center', width:76, height:76, backgroundColor:green, alignItems:'center', justifyContent:'center', borderRadius:38},
  listening:{backgroundColor:'#A23D26'},
});

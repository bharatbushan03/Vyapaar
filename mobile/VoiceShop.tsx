import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {api, ApiError, CatalogProduct, errorMessage, rupees, Shop} from './api';
import {assistant, useVoice} from './Assistant';
import {productPicture} from './catalog';
import {catalogOffer, missingSearchRoute, splitShoppingRequest, validateOfferBatch, type BatchSearchResult, type Offer} from './productSearch';
import type {Basket} from './Products';
import {batchBasketActions, hasBatchActionIntent, normalize, shoppingCommand, type BatchBasketAction} from './voiceCommands';
import {fill, Language, phrases} from './voiceLanguage';
import {Button, Field, green, Icon, styles as s} from './ui';

export type {Offer} from './productSearch';
export type BasketChange = {offer: Offer; action: 'add' | 'remove'};
type ConversationMessage = {id: number; speaker: 'you' | 'assistant'; text: string};
type Props = {
  token: string; shop?: Shop; basket: Basket; onChangeBasket: (changes: BasketChange[]) => boolean;
  language?: Language; onLanguage: (language: Language) => void;
  onCheckout: () => void; onClose: () => void; onExpired: () => void;
};

export function VoiceShop({token, shop, basket, onChangeBasket, onCheckout, onClose, onExpired, language, onLanguage}: Props) {
  const copy = phrases[language ?? 'en-IN'];
  const [results, setResults] = useState<BatchSearchResult[]>([]);
  const [request, setRequest] = useState('');
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [working, setWorking] = useState('');
  const [typing, setTyping] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const search = useRef<AbortController | null>(null);
  const typingRef = useRef(false);
  const mutedRef = useRef(false);
  const speakerRef = useRef(true);
  const activeRef = useRef(true);
  const messageId = useRef(0);
  const conversation = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const items = Object.entries(basket).filter(([, amount]) => amount > 0);
  const hasBasket = items.length > 0;
  const voice = useVoice(token, language, (text, locale) => {
    onLanguage(locale);
    void respond(text, locale);
  }, onExpired);

  useEffect(() => {
    assistant.setVoiceSpeakerEnabled?.(true);
    void voice.listen(language);
    return () => {
      activeRef.current = false;
      search.current?.abort();
      assistant.setVoiceSpeakerEnabled?.(true);
    };
  }, []);

  async function announce(body: string, locale: Language) {
    if (!activeRef.current) return;
    if (speakerRef.current) await voice.say(body, false, locale);
    if (activeRef.current && !mutedRef.current && !typingRef.current) void voice.listen(locale);
  }

  function addMessage(speaker: ConversationMessage['speaker'], text: string) {
    setMessages(previous => [...previous, {id:++messageId.current, speaker, text}]);
  }

  function batchSummary(batch: BatchSearchResult[], locale: Language) {
    const t = phrases[locale];
    const found = batch.filter(item => item.offer);
    if (!found.length) return t.missing;
    const listed = batch.map((item, index) => {
      if (!item.offer) return `${index + 1}. ${item.requested}: ${t.missing}`;
      const {product, quantity} = item.offer;
      const amount = quantity === 1 ? `${product.name} (${product.unit})` : `${quantity} ${product.unit} ${product.name}`;
      return `${index + 1}. ${amount}, ${rupees(quantity * product.price)}`;
    });
    const shopName = found[0].offer?.shop_name;
    return fill(t.batchPrompt, {items:`${listed.join('; ')}${shopName ? ' · ' + shopName : ''}`});
  }

  async function searchBatch(texts: string[], locale: Language) {
    const t = phrases[locale];
    function ask(body: string) {
      addMessage('assistant', body);
      void announce(body, locale);
    }
    const controller = new AbortController();
    search.current = controller;
    const {signal} = controller;
    setWorking(t.thinking);
    try {
      const {latitude, longitude} = await assistant.locate();
      if (signal.aborted) return;
      const items = Object.entries(basket).filter(([, amount]) => amount > 0);
      const hasBasket = items.length > 0;
      const basketShop = hasBasket ? shop?.id : undefined;
      if (hasBasket && !basketShop) throw new Error('Check the shop in your basket and try again.');
      let response: unknown;
      try {
        response = await api<unknown>('/assistant/search-batch', {method:'POST', signal, body: JSON.stringify({
          items:texts, latitude, longitude, shop_id:basketShop,
          basket:items.map(([id, quantity]) => ({product_id:Number(id), quantity})),
        })}, token);
      } catch (failure) {
        if (signal.aborted || !(failure instanceof ApiError) || !missingSearchRoute(failure.status, failure.message)) throw failure;
        const account = await api<{role:string}>('/auth/me', {signal}, token);
        if (account.role !== 'customer') { onExpired(); return; }
        const shops = await api<Shop[]>('/storefront/shops', {signal});
        const productCache = new Map<number, Promise<CatalogProduct[]>>();
        const products = (id: number) => {
          let list = productCache.get(id);
          if (!list) {
            list = api<CatalogProduct[]>(`/storefront/shops/${id}/products`, {signal});
            productCache.set(id, list);
          }
          return list;
        };
        const offers = await Promise.all(texts.map(text =>
          catalogOffer(text, {latitude, longitude}, shops, basket, basketShop, products)));
        let selectedShop = basketShop;
        if (!selectedShop) {
          const counts = new Map<number, number>();
          for (const offer of offers) if (offer) counts.set(offer.shop_id, (counts.get(offer.shop_id) ?? 0) + 1);
          selectedShop = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
        }
        response = {results:texts.map((requested, index) => {
          const offer = offers[index];
          return offer && offer.shop_id === selectedShop
            ? {requested, status:'found', offer}
            : {requested, status:'missing', offer:null};
        })};
      }
      if (signal.aborted) return;
      const batch = validateOfferBatch(response);
      setResults(batch.results);
      ask(batchSummary(batch.results, locale));
    } catch (failure) {
      if (signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) { onExpired(); return; }
      const detail = errorMessage(failure);
      const body = locale === 'en-IN' && detail !== 'Not Found' ? detail : t.retry;
      addMessage('assistant', body);
      void announce(t.retry, locale);
    } finally {
      if (!signal.aborted && search.current === controller) {
        search.current = null;
        setWorking('');
      }
    }
  }

  function applyBatchActions(actions: BatchBasketAction[], locale: Language) {
    const t = phrases[locale];
    const changes: BasketChange[] = actions.flatMap(({offer, action}) =>
      action === 'skip' ? [] : [{offer, action}]);
    if (changes.length && !onChangeBasket(changes)) return false;
    const updates = actions.map(({offer, action}) => action === 'add'
      ? fill(t.added, {item:offer.product.name})
      : action === 'remove' ? fill(t.removed, {item:offer.product.name}) : '');
    const message = updates.filter(Boolean).join(' ') || t.skipped;
    addMessage('assistant', message);
    void announce(message, locale);
    return true;
  }

  function respondToBatch(text: string, locale: Language, ask: (message: string) => void) {
    const t = phrases[locale];
    const action = batchBasketActions(text, results);
    if (action !== undefined) {
      if (!applyBatchActions(action, locale)) ask(t.retry);
      return true;
    }
    const yesNo = shoppingCommand(text, 'confirm', false);
    if (yesNo === 'add') {
      const all = results.flatMap(result => result.offer ? [{offer:result.offer, action:'add' as const}] : []);
      if (!applyBatchActions(all, locale)) ask(t.retry);
      return true;
    }
    if (yesNo === 'skip') { ask(t.skipped); return true; }
    return false;
  }

  async function respond(raw: string, detected?: Language) {
    const text = raw.trim();
    if (!text || search.current) return;
    const locale = detected ?? language ?? 'en-IN';
    const t = phrases[locale];
    function ask(body: string) {
      addMessage('assistant', body);
      void announce(body, locale);
    }
    voice.stop();
    addMessage('you', text);
    setRequest('');
    const hasBasket = Object.values(basket).some(amount => amount > 0);
    if (results.length && respondToBatch(text, locale, ask)) return;
    if (results.length && hasBatchActionIntent(text)) { ask(t.batchHelp); return; }
    if (results.length && /\b(?:this|that) (?:item|one)\b/.test(normalize(text))) { ask(t.batchHelp); return; }
    if (hasBasket && shoppingCommand(text, 'more', true) === 'checkout') { onCheckout(); return; }
    if (results.length && shoppingCommand(text, 'search', hasBasket) !== 'search') {
      ask(t.batchHelp);
      return;
    }
    const command = shoppingCommand(text, hasBasket ? 'more' : 'search', hasBasket);
    if (command === 'checkout') { onCheckout(); return; }
    if (command === 'clarify') { ask(t.clarify); return; }
    if (command === 'prompt') { ask(t.intro); return; }
    setResults([]);
    void searchBatch(splitShoppingRequest(text), locale);
  }

  function changeOffer(offer: Offer, action: BasketChange['action'], locale: Language) {
    if (!onChangeBasket([{offer, action}])) return;
    const message = action === 'add'
      ? fill(phrases[locale].added, {item:offer.product.name})
      : fill(phrases[locale].removed, {item:offer.product.name});
    addMessage('assistant', message);
    void announce(message, locale);
  }

  function switchMode() {
    const next = !typingRef.current;
    typingRef.current = next;
    setTyping(next);
    voice.stop();
    if (!next && !mutedRef.current) void voice.listen(language);
  }

  function toggleMute() {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (next) {
      if (voice.listening || voice.transcribing) voice.stop();
    } else if (!typingRef.current) {
      void voice.listen(language);
    }
  }

  function toggleSpeaker() {
    const next = !speakerRef.current;
    speakerRef.current = next;
    setSpeakerEnabled(next);
    assistant.setVoiceSpeakerEnabled?.(next);
  }

  function endCall() {
    activeRef.current = false;
    voice.stop();
    search.current?.abort();
    onClose();
  }

  const status = working || voice.transcribing ? copy.thinking :
    voice.listening ? copy.listening : muted ? 'Microphone muted' : typing ? 'Text mode' : 'Ready to listen';

  return <View style={v.screen}>
    <View style={v.header}>
      <View style={s.fill}>
        <Text style={s.subtitle}>Vyapaar AI</Text>
        <Text style={s.muted} numberOfLines={1}>{hasBasket ? 'Shopping at ' + (shop?.name ?? 'your shop') : 'Finding items at nearby shops'}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="End call" onPress={endCall} style={v.end}>
        <Icon name="close" size={18} color="#fff" /><Text style={v.endText}>End</Text>
      </Pressable>
    </View>

    <View style={v.status}>
      {working ? <ActivityIndicator color={green}/> : <View style={[v.dot, voice.listening && v.liveDot]} />}
      <Text style={s.label} accessibilityLiveRegion="polite">{status}</Text>
    </View>

    <ScrollView ref={conversation} style={v.conversation} contentContainerStyle={v.conversationContent}
      keyboardShouldPersistTaps="handled" onContentSizeChange={() => conversation.current?.scrollToEnd({animated:true})}>
      <View style={v.assistant}>
        <View style={v.avatar}><Icon name="sparkles" color="#fff" size={24}/></View>
        <Text style={s.subtitle}>How can I help?</Text>
        <Text style={[s.muted,{textAlign:'center'}]}>{copy.intro}</Text>
      </View>
      {messages.map(item => <View key={item.id} style={item.speaker === 'you' ? v.heard : v.reply}>
        <Text style={v.heardLabel}>{item.speaker === 'you' ? 'You' : 'Vyapaar AI'}</Text>
        <Text style={s.label} accessibilityLiveRegion={item.speaker === 'you' ? 'polite' : undefined}>{item.text}</Text>
      </View>)}
      {results.map((result,index) => {
        const offer = result.offer;
        return <View key={index + ':' + result.requested} style={v.offer}>
        <Text style={s.muted}>Item {index + 1} · {result.requested}</Text>
        {offer ? <>
          <View style={s.row}>
            <Image style={v.product} source={productPicture(offer.product)} />
            <View style={s.fill}>
              <Text style={s.label}>{offer.product.brand} {offer.product.name}</Text>
              <Text style={s.muted}>{offer.quantity === 1 ? offer.product.unit : `${offer.quantity} × ${offer.product.unit}`} · {rupees(offer.product.price)} each</Text>
              <Text style={s.muted}>From {offer.shop_name} · {rupees(offer.quantity * offer.product.price)} total</Text>
              <Text style={s.muted}>{offer.distance_km === null ? 'Distance unknown · Check the pickup location before ordering' :
                offer.distance_km < 0.05 ? 'Within 50 m' :
                'About ' + (offer.distance_km < 1 ? Math.round(offer.distance_km * 1000) + ' m' : offer.distance_km.toFixed(1) + ' km') + ' away'}</Text>
              {!!basket[offer.product.id] && <Text style={s.label}>In basket: {basket[offer.product.id]}</Text>}
            </View>
          </View>
          <View style={s.wrapRow}>
            <Button label={copy.addItem} icon="plus" disabled={!!working}
              onPress={() => changeOffer(offer, 'add', language ?? 'en-IN')} />
            <Button secondary label={copy.removeItem} icon="minus" disabled={!!working || !basket[offer.product.id]}
              onPress={() => changeOffer(offer, 'remove', language ?? 'en-IN')} />
          </View>
        </> : <Text style={s.muted}>{result.status === 'invalid' ? copy.retry : copy.missing}</Text>}
      </View>;
      })}
      {!!voice.error && <Text style={s.notice}>{voice.error}</Text>}
    </ScrollView>

    {typing && <View style={v.typeArea}>
      <Field autoFocus label="Type a message" placeholder="What do you need?" returnKeyType="send"
        editable={!working} value={request} maxLength={250} onChangeText={setRequest}
        onSubmitEditing={() => void respond(request)} />
      <Button label="Send" disabled={!!working || !request.trim()} onPress={() => void respond(request)} />
    </View>}

    {!typing && hasBasket && !working && <Button label={copy.done + ' · ' + copy.checkout}
      icon="basket" onPress={() => void respond(copy.done)} />}
    <Pressable accessibilityRole="button" accessibilityLabel={typing ? 'Switch to voice' : 'Switch to text'}
      onPress={switchMode} style={v.mode}>
      <Text style={v.modeText}>{typing ? 'Switch to voice' : 'Switch to text'}</Text>
    </Pressable>

    <View style={v.controls}>
      <Pressable accessibilityRole="button" accessibilityLabel={voice.listening ? 'Pause microphone' : 'Start microphone'}
        accessibilityState={{disabled:muted || !!working}} disabled={muted || !!working}
        onPress={() => voice.listening || voice.transcribing ? voice.stop() : void voice.listen(language)} style={v.control}>
        <Icon name="mic" color={voice.listening ? green : '#63736B'} size={21}/>
        <Text style={v.controlText}>{voice.listening ? 'Listening' : 'Mic'}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={muted ? 'Unmute microphone' : 'Mute microphone'}
        accessibilityState={{selected:muted}} onPress={toggleMute} style={[v.control, muted && v.selectedControl]}>
        <Icon name="mic" color={muted ? '#fff' : '#63736B'} size={21}/>
        <Text style={[v.controlText, muted && v.selectedControlText]}>{muted ? 'Unmute' : 'Mute'}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={speakerEnabled ? 'Turn AI voice off' : 'Turn AI voice on'}
        accessibilityState={{selected:speakerEnabled}} onPress={toggleSpeaker} style={[v.control, speakerEnabled && v.selectedControl]}>
        <Text style={[v.speakerGlyph, speakerEnabled && v.selectedControlText]}>{speakerEnabled ? '♪' : '×'}</Text>
        <Text style={[v.controlText, speakerEnabled && v.selectedControlText]}>Speaker</Text>
      </Pressable>
    </View>
  </View>;
}

const v = StyleSheet.create({
  screen:{flex:1, backgroundColor:'#FAFBF7', paddingHorizontal:18, paddingTop:12, paddingBottom:8, gap:12},
  header:{flexDirection:'row', alignItems:'center', gap:12},
  end:{flexDirection:'row', alignItems:'center', justifyContent:'center', gap:5, backgroundColor:'#A23D26',
    borderRadius:22, minHeight:42, paddingHorizontal:14},
  endText:{color:'#fff', fontWeight:'700'},
  status:{alignSelf:'center', flexDirection:'row', alignItems:'center', gap:8, backgroundColor:'#EAF6EB',
    borderRadius:18, paddingHorizontal:14, paddingVertical:8},
  dot:{width:8, height:8, borderRadius:4, backgroundColor:'#89958E'},
  liveDot:{backgroundColor:'#18945E'},
  conversation:{flex:1},
  conversationContent:{flexGrow:1, justifyContent:'flex-end', alignItems:'stretch', gap:15, paddingVertical:10},
  assistant:{alignItems:'center', gap:12, paddingHorizontal:18},
  avatar:{width:68, height:68, borderRadius:34, backgroundColor:green, alignItems:'center', justifyContent:'center'},
  heard:{alignSelf:'flex-end', maxWidth:'88%', backgroundColor:'#E4F3E7', borderRadius:18, paddingHorizontal:16, paddingVertical:11, gap:4},
  reply:{alignSelf:'flex-start', maxWidth:'92%', backgroundColor:'#fff', borderWidth:1, borderColor:'#DFE8E0',
    borderRadius:18, paddingHorizontal:16, paddingVertical:11, gap:4},
  heardLabel:{fontSize:12, color:'#5C6C65', fontWeight:'700'},
  offer:{backgroundColor:'#fff', borderColor:'#DFE8E0', borderWidth:1, borderRadius:18, padding:14, gap:12},
  product:{width:58, height:58, borderRadius:10, backgroundColor:'#E6EEE0'},
  typeArea:{gap:10},
  mode:{alignSelf:'center', paddingHorizontal:16, paddingVertical:8},
  modeText:{color:green, fontWeight:'700', fontSize:15},
  controls:{flexDirection:'row', justifyContent:'center', alignItems:'center', gap:16, paddingVertical:4},
  control:{minWidth:68, minHeight:60, borderRadius:18, backgroundColor:'#E8F1EA', alignItems:'center',
    justifyContent:'center', gap:3, paddingHorizontal:10},
  selectedControl:{backgroundColor:green},
  controlText:{fontSize:12, color:'#42534A', fontWeight:'700'},
  selectedControlText:{color:'#fff'},
  speakerGlyph:{fontSize:23, lineHeight:24, fontWeight:'700', color:'#63736B'},
});

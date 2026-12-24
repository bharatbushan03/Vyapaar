import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {api, ApiError, CatalogProduct, errorMessage, rupees, Shop} from './api';
import {assistant, useVoice} from './Assistant';
import {productPicture} from './catalog';
import {catalogOffer, missingSearchRoute, type Offer} from './productSearch';
import type {Basket} from './Products';
import {shoppingCommand} from './voiceCommands';
import {fill, Language, phrases} from './voiceLanguage';
import {Button, Field, green, Icon, styles as s} from './ui';

export type {Offer} from './productSearch';
type ConversationMessage = {id: number; speaker: 'you' | 'assistant'; text: string};
type Props = {
  token: string; shop?: Shop; basket: Basket; onAdd: (offer: Offer) => void;
  language?: Language; onLanguage: (language: Language) => void;
  onCheckout: () => void; onClose: () => void; onExpired: () => void;
};

export function VoiceShop({token, shop, basket, onAdd, onCheckout, onClose, onExpired, language, onLanguage}: Props) {
  const copy = phrases[language ?? 'en-IN'];
  const [offer, setOffer] = useState<Offer>();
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
        const detail = errorMessage(failure);
        const body = locale === 'en-IN' && detail !== 'Not Found' ? detail : t.retry;
        addMessage('assistant', body);
        void announce(t.retry, locale);
      }
    } finally {
      if (!signal.aborted) { search.current = null; setWorking(''); }
    }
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
      {offer && <View style={v.offer}>
        <View style={s.row}>
          <Image style={v.product} source={productPicture(offer.product)} />
          <View style={s.fill}>
            <Text style={s.label}>{offer.product.brand} {offer.product.name}</Text>
            <Text style={s.muted}>{offer.product.unit} · {rupees(offer.product.price)} each</Text>
            <Text style={s.muted}>{offer.distance_km === null ? 'Distance unknown · Check the pickup location before ordering' :
              offer.distance_km < 0.05 ? 'Within 50 m' :
              'About ' + (offer.distance_km < 1 ? Math.round(offer.distance_km * 1000) + ' m' : offer.distance_km.toFixed(1) + ' km') + ' away'}</Text>
          </View>
        </View>
        <View style={s.wrapRow}>
          <Button label={copy.yes} icon="plus" disabled={!!working} onPress={() => void respond(copy.yes)}/>
          <Button secondary label={copy.no} disabled={!!working} onPress={() => void respond(copy.no)}/>
        </View>
      </View>}
      {!!voice.error && <Text style={s.notice}>{voice.error}</Text>}
    </ScrollView>

    {typing && <View style={v.typeArea}>
      <Field autoFocus label="Type a message" placeholder="What do you need?" returnKeyType="send"
        editable={!working} value={request} maxLength={250} onChangeText={setRequest}
        onSubmitEditing={() => void respond(request)} />
      <Button label="Send" disabled={!!working || !request.trim()} onPress={() => void respond(request)} />
    </View>}

    {!typing && hasBasket && !offer && !working && <Button label={copy.done + ' · ' + copy.checkout}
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

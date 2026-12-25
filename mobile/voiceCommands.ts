import type {BatchSearchResult, Offer} from './productSearch';

export type Stage = 'search' | 'confirm' | 'more';

export function normalize(text: string) {
  return text.normalize('NFC').toLowerCase().replace(/[’'\u200c\u200d]/g, '')
    .replace(/[।॥]|[^a-z0-9\u0900-\u0d7f]+/g, ' ').replace(/\s+/g, ' ').trim();
}

// Full-phrase matches only. “Yes” to another question must never add an unconfirmed item.
const words = (list: string) => new Set(list.split('|').map(normalize));
const accept = words('हाँ|हां|हाँ जी|हां जी|जी हाँ|जी हां|जोड़ दो|हाँ जोड़ दो|डाल दो|हो|होय|हां डाल दो|হ্যাঁ|হ্যা|হ্যাঁ দিন|હા|હા જી|ਹਾਂ|ਹਾਂ ਜੀ|ஆம்|ஆமாம்|சேர்க்கவும்|అవును|చేర్చండి|ಹೌದು|ಸೇರಿಸಿ|അതെ|ചേർക്കൂ');
const negative = words('नहीं|नही|ना|मत जोड़ो|छोड़ दो|नाही|नको|না|লাগবে না|ના|નથી|ਨਹੀਂ|ਨਾ|இல்லை|வேண்டாம்|కాదు|వద్దు|లేదు|ಇಲ್ಲ|ಬೇಡ|വേണ്ട|അല്ല|ഇല്ല');
const okay = words('ठीक है|ठीक हैं|ठीक आहे|ठीक|ओके|ठीक है जी|theek hai|thik hai|ঠিক আছে|બરાબર|ઠીક છે|ਠੀਕ ਹੈ|சரி|ஓகே|సరే|ఓకే|ಸರಿ|ശരി|ഓക്കേ');
const enough = words('बस|बस इतना ही|इतना ही|और कुछ नहीं|बस ठीक है|हो गया|बस एवढेच|एवढेच|आणखी नको|bas|bas itna hi|এইটুকুই|আর কিছু না|આટલું જ|બસ|ਬੱਸ ਇੰਨਾ ਹੀ|ਬੱਸ|இவ்வளவுதான்|போதும்|ఇంతే|చాలు|ಇಷ್ಟೇ|ಸಾಕು|ഇത്ര മതി|മതി');

export function shoppingCommand(text: string, stage: Stage, hasBasket: boolean) {
  const phrase = normalize(text).replace(/ please$/, '');
  const yes = /^(yes|yeah|yep|sure|ok|okay|yes add it|add it|add to (my )?(cart|basket)|book it|yes book it|go ahead|confirm|haan)$/.test(phrase);
  const no = /^(no|nope|no thanks|skip|skip it|dont add it|cancel|nahi)$/.test(phrase);
  const done = /^(thats (ok|okay|all|it|enough|fine)|that is (ok|okay|all|it)|nothing else|no more( items)?|i(m| am) done|done|finish|checkout|check out|go to (checkout|payment)|proceed to payment)$/.test(phrase);
  const agree = yes || accept.has(phrase) || okay.has(phrase);
  const decline = no || negative.has(phrase);
  const finish = done || enough.has(phrase);
  if (stage === 'confirm') return agree ? 'add' : decline ? 'skip' : 'clarify';
  if (hasBasket && (finish || (stage === 'more' && (negative.has(phrase) || okay.has(phrase) || /^(no|no thanks|nope|ok|okay)$/.test(phrase))))) return 'checkout';
  if (agree || decline || finish || /^(more|more items|yes more|add more|something else)$/.test(phrase)) return 'prompt';
  return 'search';
}

export type BatchBasketAction = {offer: Offer; action: 'add' | 'remove' | 'skip'};

const batchActionPatterns: {action: BatchBasketAction['action']; pattern: RegExp}[] = [
  {action:'skip', pattern:/(?:^| )(?:dont add|do not add|skip|leave)(?= |$)|(?:छोड़|छोड|वगळ|বাধ|বাদ|છોડ|ਛੱਡ|தவிர்|விடு|వదిలి|ಬೇಡ|ഒഴിവാക്ക)/g},
  {action:'remove', pattern:/(?:^| )(?:remove|delete|take out)(?= |$)|(?:हटा|निकाल|काढ|সরান|કાઢી|ਹટਾ|அகற்று|நீக்கு|తొలగించు|ತೆಗೆದು|ನೀಕಿ|നീക്കു)/g},
  {action:'add', pattern:/(?:^| )(?:add|include|put in)(?= |$)|(?:जोड़|जोड|डाल|ઉમેર|ટાકો|ਜੋੜ|যোগ|রাখ|சேர|చేర్చ|ಸೇರಿಸ|ചേർക്ക)/g},
];

export function hasBatchActionIntent(text: string) {
  const phrase = normalize(text);
  return batchActionPatterns.some(({pattern}) => {
    pattern.lastIndex = 0;
    return pattern.test(phrase);
  });
}

export function batchBasketActions(text: string, results: BatchSearchResult[]): BatchBasketAction[] | undefined {
  const phrase = normalize(text);
  const offers = results.flatMap((result, index) => result.offer ? [{offer:result.offer, index}] : []);
  if (!offers.length) return undefined;
  if (offers.length === 2 && /^(leave|skip) this (item|one) and add this (item|one)$/.test(phrase)) {
    return [{offer:offers[0].offer, action:'skip'}, {offer:offers[1].offer, action:'add'}];
  }
  if (/^(add all|add everything|all of them)$/.test(phrase)) {
    return offers.map(({offer}) => ({offer, action:'add'}));
  }
  if (/^(remove all|remove everything)$/.test(phrase)) {
    return offers.map(({offer}) => ({offer, action:'remove'}));
  }

  const targets: {index: number; position: number; length: number}[] = [];
  const variants = new Map<string, Set<number>>();
  for (const {offer, index} of offers) {
    const name = normalize(offer.product.name);
    const brand = normalize(offer.product.brand);
    const values = [name, brand ? `${brand} ${name}` : '', ...name.split(' ').filter(word => word.length > 2)];
    for (const value of values) {
      if (!value) continue;
      if (!variants.has(value)) variants.set(value, new Set());
      variants.get(value)?.add(index);
    }
  }
  for (const [value, indexes] of variants) {
    if (indexes.size !== 1) continue;
    const index = [...indexes][0];
    let position = phrase.indexOf(value);
    while (position >= 0) {
      const before = position === 0 || phrase[position - 1] === ' ';
      const after = position + value.length === phrase.length || phrase[position + value.length] === ' ';
      if (before && after) targets.push({index, position, length:value.length});
      position = phrase.indexOf(value, position + value.length);
    }
  }
  const ordinal = new Map([
    ['first',1], ['second',2], ['third',3], ['fourth',4], ['fifth',5],
    ['sixth',6], ['seventh',7], ['eighth',8], ['ninth',9], ['tenth',10],
  ]);
  const numbered = /\b(?:item|number) (\d+)\b/g;
  let numberMatch: RegExpExecArray | null;
  while ((numberMatch = numbered.exec(phrase))) {
    const index = Number(numberMatch[1]) - 1;
    if (offers.some(item => item.index === index)) targets.push({index, position:numberMatch.index, length:numberMatch[0].length});
  }
  const numberWords = new Map([
    ['one',1], ['two',2], ['three',3], ['four',4], ['five',5],
    ['six',6], ['seven',7], ['eight',8], ['nine',9], ['ten',10],
  ]);
  const spokenNumber = new RegExp(`(?:^| )(?:item|number) (${[...numberWords.keys()].join('|')})(?= |$)`, 'g');
  let spokenMatch: RegExpExecArray | null;
  while ((spokenMatch = spokenNumber.exec(phrase))) {
    const index = (numberWords.get(spokenMatch[1]) ?? 0) - 1;
    if (offers.some(item => item.index === index)) targets.push({index, position:spokenMatch.index, length:spokenMatch[0].length});
  }
  const ordinalWords = [...ordinal.keys()].join('|');
  const ordinalPattern = new RegExp(`\\b(${ordinalWords})\\b`, 'g');
  let ordinalMatch: RegExpExecArray | null;
  while ((ordinalMatch = ordinalPattern.exec(phrase))) {
    const index = (ordinal.get(ordinalMatch[1]) ?? 0) - 1;
    if (offers.some(item => item.index === index)) targets.push({index, position:ordinalMatch.index, length:ordinalMatch[0].length});
  }

  const actionPatterns: {action: BatchBasketAction['action']; pattern: RegExp}[] = [
    {action:'skip', pattern:/(?:^| )(?:dont add|do not add|skip|leave)(?= |$)|(?:छोड़|छोड|वगळ|বাধ|বাদ|છોડ|ਛੱਡ|தவிர்|விடு|వదిలి|ಬೇಡ|ഒഴിവാക്ക)/g},
    {action:'remove', pattern:/(?:^| )(?:remove|delete|take out)(?= |$)|(?:हटा|निकाल|काढ|সরান|કાઢી|ਹਟਾ|அகற்று|நீக்கு|తొలగించు|ತೆಗೆದು|ನೀಕಿ|നീക്കു)/g},
    {action:'add', pattern:/(?:^| )(?:add|include|put in)(?= |$)|(?:जोड़|जोड|डाल|ઉમેર|ਜੋੜ|যোগ|রাখ|சேர|చేర్చ|ಸೇರಿಸ|ചേർക്ക)/g},
  ];
  const actions: {action: BatchBasketAction['action']; position: number}[] = [];
  for (const entry of actionPatterns) {
    let match: RegExpExecArray | null;
    while ((match = entry.pattern.exec(phrase))) {
      actions.push({action:entry.action, position:match.index + match[0].length - match[0].trimStart().length});
    }
  }
  actions.sort((a, b) => a.position - b.position);
  const selected = new Map<number, BatchBasketAction['action']>();
  for (const target of targets.sort((a, b) => a.position - b.position || b.length - a.length)) {
    const applicable = actions.filter(item => item.position <= target.position);
    const action = applicable[applicable.length - 1]?.action;
    if (action) selected.set(target.index, action);
  }
  if (!selected.size) return undefined;
  return offers.flatMap(({offer, index}) => {
    const action = selected.get(index);
    return action ? [{offer, action}] : [];
  });
}

export type PendingPickup = {
  id: string; shop_id: number; shop_name: string; customer_name: string; items: string; status: string;
};

export function readyMatches(text: string, orders: PendingPickup[], shopId: number) {
  const phrase = normalize(text);
  // Require an affirmative, complete ready command. Never resolve a fuzzy name or a partial code.
  const match = phrase.match(/^(?:please )?(?:mark )?(.+?) (?:is |as )?ready(?: (?:please )?(?:wake|notify|tell|alert) (?:him|her|them|the customer))?$/);
  if (/\b(not|isnt|never|dont|cancel|almost|nearly|yet)\b/.test(phrase) || text.includes('?')) return [];
  const native = phrase.match(/^(.+?) (?:का |की |चा |ची |दा |ਦਾ |નો |এর )?(?:ऑर्डर|आर्डर|অর্ডার|ઓર્ડર|ਆਰਡਰ|ஆர்டர்|ఆర్డర్|ಆರ್ಡರ್|ഓർഡർ|order) (?:तैयार है|तयार आहे|तैयार|तयार|তৈরি|તૈયાર છે|ਤਿਆਰ ਹੈ|தயார்|సిద్ధంగా ఉంది|ಸಿದ್ಧವಾಗಿದೆ|തയ്യാറാണ്|റെഡി|ready)(?: उसे बता दो| उन्हें बता दो| सूचना भेजो)?$/);
  const target = native?.[1] ?? match?.[1].replace(/^(?:the )?order (?:for )?/, '').replace(/ order$/, '');
  if (!target) return [];
  return matchingPickups(target, orders, shopId);
}

export function matchingPickups(target: string, orders: PendingPickup[], shopId: number) {
  target = normalize(target);
  if (!target) return [];
  const placed = orders.filter(order => order.shop_id === shopId && order.status === 'placed');
  return placed.filter(order => {
    const name = normalize(order.customer_name);
    const first = name.split(' ')[0];
    return [name, name + 's', first, first + 's'].includes(target) ||
      order.id.slice(0, 12).toLowerCase().replace(/-/g, '') === target.replace(/ /g, '');
  });
}

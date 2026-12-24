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

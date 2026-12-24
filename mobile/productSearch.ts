import type {CatalogProduct, Shop} from './api';
import type {Point} from './shopLocations';

export type Offer = {
  shop_id: number; shop_name: string; distance_km: number | null;
  product: CatalogProduct; quantity: number;
};

const aliases: Record<string, string> = {
  doodh:'milk', dudh:'milk', dahi:'curd', anda:'egg', ande:'egg', tamatar:'tomato',
  seb:'apple', kela:'banana', kele:'banana', pyaz:'onion', pyaaz:'onion', chawal:'rice',
  aata:'atta', adrak:'ginger', alu:'potato', aloo:'potato', dhaniya:'coriander', gajar:'carrot',
  palak:'spinach', mirch:'chilli', haldi:'turmeric', daal:'dal', sabun:'soap', saboon:'soap', sope:'soap',
};
for (const [english, names] of Object.entries({
  soap:'साबुन साबण সাবান સાબુ ਸਾਬਣ சோப்பு సబ్బు ಸಾಬೂನು സോപ്പ്',
  milk:'दूध দুধ દૂધ ਦੁੱਧ பால் పాలు ಹಾಲು പാൽ',
  rice:'चावल तांदूळ চাল ચોખા ਚੌਲ அரிசி బియ్యం ಅಕ್ಕಿ അരി',
  bread:'ब्रेड पाव পাউরুটি બ્રેડ ਬਰੈੱਡ பிரெட் బ్రెడ్ ಬ್ರೆಡ್ ബ്രെഡ്',
  salt:'नमक मीठ লবণ મીઠું ਲੂਣ உப்பு ఉప్పు ಉಪ್ಪು ഉപ്പ്',
})) {
  for (const word of names.split(' ')) aliases[word] = english;
}

const prepared = new Set('juice drink shake soda chip cookie biscuit jam sauce ketchup powder flour oil candy pickle syrup cake paste'.split(' '));

function words(value: string) {
  return (value.normalize('NFC').toLowerCase().match(/[a-z0-9\u0900-\u0963\u0966-\u0d7f]+/g) ?? [])
    .map(word => Object.hasOwn(aliases, word) ? aliases[word] : word.replace(/oes$/, 'o').replace(/(.)s$/, '$1'));
}

// One missing, extra, swapped or mistyped letter. Never correct quantities or short codes.
function typo(a: string, b: string) {
  if ((a === 'soap' && b === 'soup') || (a === 'soup' && b === 'soap')) return false;
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 3 ||
      Math.max(a.length, b.length) < 4 || /\d/.test(a + b)) return false;
  if (a.length > b.length) return typo(b, a);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

// Rank exact names first. A matching brand alone must not select an unrelated item.
function matchCost(product: CatalogProduct, terms: string[]) {
  const name = words(product.name);
  const tokens = [...new Set([...name, ...words(product.brand)])];
  const matched = new Set<string>();
  let edits = 0;
  for (const term of new Set(terms)) {
    const word = tokens.includes(term) ? term : tokens.find(t => !matched.has(t) && typo(term, t));
    if (!word || matched.has(word)) return Infinity;
    matched.add(word);
    if (term !== word) edits++;
  }
  if (!name.some(word => matched.has(word)) || name.some(word => prepared.has(word) && !matched.has(word))) return Infinity;
  return edits;
}

export function matches(product: CatalogProduct, query: string) {
  const haystack = [product.name, product.brand, product.category].join(' ').toLowerCase();
  const term = query.trim().toLowerCase();
  return haystack.includes(term) || Number.isFinite(matchCost(product, words(term)));
}

export function matchList(text: string, catalog: CatalogProduct[]) {
  const terms = text.split(/[,;\n]+/).map(item => item.trim().toLowerCase()).filter(Boolean);
  const found = new Map<number, CatalogProduct>();
  const missing: string[] = [];
  for (const term of new Set(terms)) {
    const query = words(term);
    const [best] = catalog.filter(item => item.available)
      .map(item => ({item, cost:matchCost(item, query)})).filter(match => Number.isFinite(match.cost))
      .sort((a, b) => a.cost - b.cost || a.item.price - b.item.price);
    if (best) found.set(best.item.id, best.item);
    else missing.push(term);
  }
  return {found:[...found.values()], missing};
}

const fillers = new Set(('मुझे चाहिए खरीदना खरीदनी है चाहिये मला हवे हवा आहे पाहिजे আমাকে চাই লাগবে ' +
  'મને જોઈએ છે ਮੈਨੂੰ ਚਾਹੀਦਾ ਹੈ எனக்கு வேண்டும் కావాలి నాకు ನನಗೆ ಬೇಕು എനിക്ക് വേണം mujhe chahiye kharidna hai').split(' '));

function parseRequest(text: string) {
  const phrase = text.normalize('NFC').toLowerCase().trim().replace(/[.?!।]+$/, '').split(/\s+/)
    .filter(word => !fillers.has(word)).join(' ')
    .replace(/^i (?:ne+d+|wnat) /, 'i need ')
    .replace(/^i (?:need|want) (?:to )?(?:by|biy|bui|buyy) /, 'buy ')
    .replace(/^(?:(?:please|can you|could you|i would like|i['’]d like|i need|i want|to|buy|get|add|find|me|some|a|an|also|more) )+/, '')
    .replace(/^(?:bar|piece|pack) of /, '')
    .replace(/ (?:please|to my (?:cart|basket))$/, '');
  if (/\b(?:and|or|not|don['’]?t|cancel|pay)\b|[,;]|^[-+]/.test(phrase)) return;
  const parts = phrase.match(/^(?:(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|एक|दो)\s*(?:(kg|kilos?|kilograms?|litres?|liters?|ltr|l|grams?|g|ml|bars?|packs?|pieces?)\b\s*(?:of )?)?)?(.+)$/);
  if (!parts) return;
  const [, amount = '1', unit = '', item] = parts;
  const number = ['zero','one','two','three','four','five','six','seven','eight','nine','ten'].indexOf(amount);
  const count = number > 0 ? number : amount === 'एक' ? 1 : amount === 'दो' ? 2 : Number(amount);
  const quantity = /^(g|grams?|ml)$/.test(unit) ? count / 1000 : count;
  const measure = /^[kg]/.test(unit) ? 'kg' : /^[lm]/.test(unit) ? 'ltr' : 'count';
  const terms = words(item);
  if (terms.length && terms.length <= 12 && quantity > 0 && quantity <= 99) return {terms, quantity, measure};
}

function distance(point: Point, shop: Shop) {
  const {latitude, longitude} = shop;
  if (typeof latitude !== 'number' || typeof longitude !== 'number' ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  const rad = Math.PI / 180;
  const h = Math.sin((latitude - point.latitude) * rad / 2) ** 2 +
    Math.cos(point.latitude * rad) * Math.cos(latitude * rad) * Math.sin((longitude - point.longitude) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function missingSearchRoute(status: number, message: string) {
  return status === 404 && (message === 'Not Found' || message.startsWith('No pickup pin is available'));
}

// Compatibility for servers that only expose the public catalog. Checkout still validates stock.
export async function catalogOffer(text: string, point: Point, shops: Shop[], basket: Record<number, number>,
  basketShop: number | undefined, products: (shopId: number) => Promise<CatalogProduct[]>): Promise<Offer | undefined> {
  const request = parseRequest(text);
  if (!request) return;
  const {terms, quantity, measure} = request;
  let best: Offer | undefined;
  let bestCost = Infinity;
  const candidates = shops.filter(shop => basketShop === undefined || shop.id === basketShop)
    .map(shop => ({shop, km:distance(point, shop)})).sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
  for (const {shop, km} of candidates) {
    for (const product of await products(shop.id)) {
      if (!product.available) continue;
      const unit = product.unit.trim().toLowerCase();
      const bulk = ['kg','l','litre','liter','ltr'].includes(unit);
      if (measure !== 'count' && (!bulk || (measure === 'kg') !== (unit === 'kg'))) continue;
      const total = (basket[product.id] ?? 0) + quantity;
      if (total > 99 || total % (bulk ? 0.25 : 1)) continue;
      const cost = matchCost(product, terms);
      if (!Number.isFinite(cost) || cost > bestCost) continue;
      if (best && cost === bestCost && (best.shop_id !== shop.id || product.price >= best.product.price)) continue;
      bestCost = cost;
      best = {shop_id:shop.id, shop_name:shop.name, distance_km:km, product, quantity};
    }
    if (bestCost === 0) break;
  }
  return best;
}

import type {Product} from './api';
import {words} from './productSearch.ts';

export function quantityStep(unit:string) {
  return ['kg','l','litre','liter','ltr'].includes(unit.trim().toLowerCase()) ? 0.25 : 1;
}

export const stockFilters = ['All','Low stock','Sold out','Expiring','Expired','Incomplete'] as const;
export type StockFilter = typeof stockFilters[number];

export function inventoryReport(products:Product[], units:Record<number,number> = {}, now = Date.now()) {
  const india = now + 330 * 60_000;
  const today = new Date(india).toISOString().slice(0,10);
  const week = new Date(india + 7 * 86400000).toISOString().slice(0,10);
  const counts:Record<StockFilter,number> = {All:products.length,'Low stock':0,'Sold out':0,Expired:0,Expiring:0,Incomplete:0};
  const inventory = products.map(product=>{
    const flags:StockFilter[] = [];
    const {quantity,expiry_date,price,unit,id} = product;
    const step = quantityStep(unit);
    if (quantity !== null && quantity < step) flags.push('Sold out');
    else if (quantity !== null && quantity <= 5) flags.push('Low stock');
    if (expiry_date && expiry_date < today) flags.push('Expired');
    else if (expiry_date && expiry_date <= week) flags.push('Expiring');
    if (quantity === null || price === null) flags.push('Incomplete');
    for (const flag of flags) counts[flag]++;
    const sold = units[id] ?? 0;
    const suggested = sold > 0 && quantity !== null ? Math.max(0, Math.ceil((sold-quantity)/step)*step) : null;
    return {product,flags,sold,suggested};
  });
  const restock = inventory.filter(({flags,suggested})=>!flags.includes('Expired') &&
    (!!suggested || flags.includes('Sold out') || flags.includes('Low stock')))
    .sort((a,b)=>Number(b.flags.includes('Sold out'))-Number(a.flags.includes('Sold out')) || (b.suggested ?? 0)-(a.suggested ?? 0));
  return {inventory,counts,restock};
}

export type Command = {action:'add'|'set'|'price'|'new'; name:string; amount:number; unit?:string|null; price?:number|null; category?:string|null};
export type Proposal = {product:Product; changes:{quantity?:number; price?:number}};

// Nearest-neighbour classifier trained only on this store's labelled products.
// Downweight words shared by many items and abstain on weak or tied categories.
export function suggestCategory(name:string, products:Product[]) {
  const tokens = (text:string)=>new Set(words(text).filter(w=>w.length>1 && !/\d/.test(w)));
  const target = tokens(name);
  if (!target.size) return;
  const frequency = new Map<string,number>();
  const examples = products.filter(p=>p.category && p.category!=='Uncategorised').map(p=>{
    const terms = tokens(p.name);
    terms.forEach(t=>frequency.set(t,1+(frequency.get(t) ?? 0)));
    return {terms,category:p.category};
  });
  const weight = (t:string)=>1+Math.log((1+examples.length)/(1+(frequency.get(t) ?? 0)));
  const length = (set:Set<string>)=>Math.sqrt([...set].reduce((sum,t)=>sum+weight(t)**2,0));
  const norm = length(target);
  const scores = new Map<string,number>();
  for (const {category,terms} of examples) {
    const overlap = [...terms].filter(t=>target.has(t)).reduce((sum,t)=>sum+weight(t)**2,0);
    if (overlap) scores.set(category,Math.max(scores.get(category) ?? 0,overlap/(norm*length(terms))));
  }
  const [best,next] = [...scores].sort((a,b)=>b[1]-a[1]);
  return best && best[1]>=0.48 && best[1]-(next?.[1] ?? 0)>0.12 ? best[0] : undefined;
}

const units:Record<string,string> = {kg:'kg',kgs:'kg',kilo:'kg',kilos:'kg',kilograms:'kg',kilogram:'kg',
  l:'ltr',litres:'ltr',litre:'ltr',ltr:'ltr',liters:'ltr',liter:'ltr',g:'g',ml:'ml',pieces:'pieces',pcs:'pieces',piece:'pieces'};
function normalize(unit:string) {
  const lower = unit.toLowerCase().trim();
  return Object.hasOwn(units,lower) ? units[lower] : lower;
}

export function unsafeRequest(text:string) {
  return /[?？]|\b(no|not|never|don['’]?t|cancel|nahi|mat|minus|except|without|maybe|should|if)\b|नहीं|मत\s|[-−]\s*\d/i.test(text);
}

// Handle common commands without waiting for a network round trip. Leave unfamiliar
// grammar to the language model rather than guessing how to interpret numbers.
export function localCommands(text:string):Command[] {
  if (unsafeRequest(text) || /\d,\d/.test(text)) return [];
  const parts = text.toLowerCase().trim().replace(/[.!।]$/,'')
    .replace(/[०-९]/g,d=>String(d.charCodeAt(0)-2406))
    .replace(/किलोग्राम|किलो/g,'kg').replace(/लीटर/g,'ltr').replace(/पीस/g,'pieces')
    .replace(/(?:\s+और\s+|\s+aur\s+)(?=.+(?:जोड़ो|बढ़ाओ|jodo|badhao)$)/g,' and ')
    .replace(/^(.+?) (?:जोड़ो|जोड़ दो|बढ़ाओ|jodo|badhao)$/,'add $1')
    .split(/\s*(?:[,;\n]|\s+(?:and|aur|और)\s+)\s*/);
  if (parts.length > 10) return [];
  const result:Command[] = [];
  for (let part of parts) {
    part = part.trim().replace(/[.!।]$/,'')
      .replace(/^(.+?) (?:का|ka) (?:दाम|भाव|price|rate) (?:₹\s*)?(\d+(?:\.\d+)?)(?: रुपये)? (?:करो|कर दो|karo)$/,'set $1 price to $2')
      .replace(/^(.+?) (?:का|ka) (?:स्टॉक|stock) (.+?) (?:करो|कर दो|karo)$/,'set $1 stock to $2')
      .replace(/^(.+?) (?:जोड़ो|जोड़ दो|बढ़ाओ|jodo|badhao)$/,'add $1');
    const price = part.match(/^(?:set |change )?(?:price of (.+?)|(.+?) price) (?:to |at )?(?:₹\s*|rs\.? )?(\d+(?:\.\d{1,2})?)$/);
    const stock = part.match(/^(?:set|change) (?:stock of (.+?)|(.+?)(?: stock)?) to (\d+(?:\.\d+)?)(?:\s*([a-z]+))?$/);
    if (price) result.push({action:'price',name:price[1] || price[2],amount:Number(price[3])});
    else if (stock) result.push({action:'set',name:stock[1] || stock[2],amount:Number(stock[3]),unit:stock[4]});
    else {
      const add = part.match(/^(?:(add|received?|restock|new|create|add new) )?(\d+(?:\.\d+)?)\s*(kg|kgs|kilograms?|kilos?|ltr|litres?|liters?|l|ml|g|pcs|pieces?)? (?:of )?(.+?)(?: (?:at|for) (?:₹\s*|rs\.? )?(\d+(?:\.\d{1,2})?))?$/);
      if (!add || (!add[1] && result[result.length-1]?.action !== 'add') || /\d/.test(add[4])) return [];
      result.push({action:['new','create','add new'].includes(add[1])?'new':'add',
        amount:Number(add[2]),unit:add[3], name:add[4],price:add[5] ? Number(add[5]) : null});
    }
  }
  return result;
}

function validMoney(value:number) {
  return Number.isFinite(value) && value>0 && value<100000000 && Math.abs(value*100-Math.round(value*100))<0.000001;
}
export function planChanges(commands:Command[], products:Product[]) {
  const proposals:Proposal[] = [];
  const issues:string[] = [];
  let create:Command | undefined;
  if (!Array.isArray(commands) || !commands.length || commands.length>10) {
    issues.push('Try “Add 5 kg rice” or “Set milk price to 55”. Use one command per line.');
    return {proposals,issues,create};
  }
  for (const command of commands) {
    if (!command || !['add','set','price','new'].includes(command.action) || typeof command.name !== 'string' ||
        !command.name.trim() || command.name.length>120 || !Number.isFinite(command.amount) ||
        command.amount<0 || command.amount>1000000 || (command.unit != null && typeof command.unit !== 'string') ||
        (command.price != null && (!validMoney(command.price) || !['add','new'].includes(command.action))) ||
        (command.action==='price' && !validMoney(command.amount)) || (command.action==='add' && command.amount===0)) {
      issues.push('Check the product, amount and price in your request.'); continue;
    }
    const {amount,action,name} = command;
    const key = words(name).join(' ');
    const matches = products.filter(p=>key && (words(p.name).join(' ')===key ||
      words(p.brand+' '+p.name).join(' ')===key || p.barcode && p.barcode===name.trim()));
    if (action==='new') {
      if (commands.length!==1 || matches.length || !key) issues.push('Create one new product at a time. Check for existing names first.');
      else create = {...command,unit:normalize(command.unit || 'pieces')};
      continue;
    }
    if (matches.length!==1) {
      issues.push(matches.length ? name+' matches several products. Include the brand or barcode.' :
        'No exact match for “'+name+'”. Use its full name or barcode.'); continue;
    }
    const product = matches[0];
    if (command.unit && normalize(command.unit)!==normalize(product.unit)) {
      issues.push(product.name+' is sold in '+product.unit+'. Check the unit.'); continue;
    }
    if (action==='add' && product.quantity===null) {
      issues.push('Set the current stock for '+product.name+' first.'); continue;
    }
    const changes:Proposal['changes'] = {};
    if (action==='price') changes.price=amount;
    else {
      const quantity = action==='set' ? amount : (product.quantity ?? 0)+amount;
      if (quantity % quantityStep(product.unit)) {
        issues.push('Check the quantity for '+product.name+' ('+product.unit+').'); continue;
      }
      changes.quantity = quantity;
      if (command.price != null) changes.price = command.price;
    }
    const previous = proposals.find(p=>p.product.id===product.id);
    if (!previous) proposals.push({product,changes});
    else if (Object.keys(changes).some(k=>k in previous.changes)) issues.push('Give one change per field for '+product.name+'.');
    else Object.assign(previous.changes,changes);
  }
  // A partly understood delivery must not silently omit a line.
  if (issues.length) return {proposals:[],issues,create:undefined};
  return {proposals,issues,create};
}

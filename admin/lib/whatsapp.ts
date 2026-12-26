import type {Order} from './api';

export type Channel = {enabled:boolean; number:string; storefront_url:string};
export type ShareMessage = {url:string; message:string; link?:string};
export type Summary = {
  id:string; reference:string; shop_id:number; shop_name:string; customer_name?:string;
  pickup_at:string; expires_at:string; total:number; version:number;
  status:'pending'|'accepted'|'revision_requested'|'rejected'|'confirmed'|'expired';
};
export type Line = {product_id:number; name:string; unit:string; quantity:number; price:number|null; subtotal:number; stock?:number};
export type Draft = Summary & {
  requested:Line[]; proposed:Line[]|null; current?:Line[]; current_total?:number; changed?:boolean; enough?:boolean;
  customer?:{name:string; phone:string|null}; order?:Order; online_payments:boolean;
};
export type Created = Pick<Summary,'id'|'reference'|'pickup_at'|'total'|'expires_at'> & {share:ShareMessage};
export const labels = {pending:'Awaiting shop review',accepted:'Accepted by shop',revision_requested:'Revised by shop',
  rejected:'Declined',confirmed:'Confirmed',expired:'Expired'};
export const when = (iso:string)=>new Date(iso).toLocaleString('en-IN',{
  day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata',
})+' IST';
export const endpoint = (id:string)=>'/whatsapp/drafts/'+id;
export function revision(draft:Draft, edit:Record<number,string>) {
  return draft.requested.map(line=>{
    const raw = edit[line.product_id] ?? String(line.quantity);
    if (!/^\d+(?:\.\d{1,3})?$/.test(raw.trim()) || Number(raw)>line.quantity)
      throw new Error('Enter a quantity from 0 to '+line.quantity+' for '+line.name+'.');
    return {product_id:line.product_id,quantity:Number(raw)};
  }).filter(line=>line.quantity>0);
}
export function originalAmounts(draft:Draft) {
  return Object.fromEntries((draft.current ?? []).map(line=>[line.product_id,String(line.quantity)]));
}

import { BACKEND_URL } from './backend';
import type {Language} from './voiceLanguage';

export type Shop = {
  whatsapp_enabled?:boolean;
  id: number; name: string; city: string; online_payments?: boolean;
  latitude?: number | null; longitude?: number | null; address?: string;
};
export type Photo = {id:string; url:string; credit?:{title:string;source:string;author:string;license:string;license_url:string}|null};
export type CatalogProduct = { photos?:Photo[]; id: number; name: string; brand: string; category: string; price: number; unit: string; available: boolean; image_url?: string | null };
export type Product = Omit<CatalogProduct, 'available' | 'price'> & {
  price: number | null; quantity: number | null; quality_note: string; expiry_date: string | null;
  batch_number: string; barcode: string;
};
export type Order = {
  source?:'app'|'whatsapp'; pickup_at?:string|null;
  voice_language?: Language | null;
  id: string; shop_id: number; code: string; status: string; customer_name: string; total: number;
  payment_mode?: 'pickup' | 'online';
  payment_status?: 'at_pickup' | 'pending' | 'paid' | 'cancelled' | 'expired';
  items: { image_url?:string|null; product_id: number; name: string; quantity: number }[];
};
export type ShopPaymentAccount = { online_payments: boolean; vendor_id: string | null };
export type Session = { access_token: string; account: { id: number; full_name: string; role: 'shopkeeper' | 'customer' } };
const base = BACKEND_URL.replace(/\/+$/, '');
const format = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const rupees = (value: number) => format.format(value);
export function errorMessage(error: unknown) {
  if (!(error instanceof Error)) return 'The request failed.';
  if (error.message === 'Network request failed') return 'Can’t reach Vyapaar. Check your internet connection.';
  return error.message;
}
export const orderStatus = (order: Order) => order.status.replace(/_/g, ' ');
export const paymentLabel = (order: Order) => {
  if (order.payment_mode !== 'online') {
    return order.status === 'completed' ? 'Paid at pickup' : order.status === 'cancelled' ? 'Cancelled' : 'Pay at pickup';
  }
  if (order.payment_status === 'paid') return 'Paid online';
  if (order.payment_status === 'expired') return 'Payment expired';
  if (order.payment_status === 'cancelled') return 'Payment cancelled';
  return 'Online payment pending';
};

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
  }
}

export async function api<T>(path: string, options: RequestInit = {}, key?: string): Promise<T> {
  const headers = new Headers(options.headers);
  if (typeof options.body === 'string') headers.set('Content-Type', 'application/json');
  if (key) headers.set('Authorization', `Bearer ${key}`);
  const response = await fetch(`${base}/api/v1${path}`, { ...options, headers });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = data?.detail;
    const message = typeof detail === 'string' ? detail : Array.isArray(detail)
      ? detail.map(item => item.msg).join(' ') : `Request failed (${response.status}).`;
    throw new ApiError(message, response.status);
  }
  return data as T;
}

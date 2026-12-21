import { Platform } from 'react-native';

export type Shop = { id: number; name: string; city: string; online_payments?: boolean };
export type CatalogProduct = { id: number; name: string; brand: string; category: string; price: number; unit: string; available: boolean };
export type Product = Omit<CatalogProduct, 'available' | 'price'> & {
  price: number | null; quantity: number | null; quality_note: string; expiry_date: string | null;
  batch_number: string; barcode: string;
};
export type Order = {
  id: string; shop_id: number; code: string; status: string; customer_name: string; total: number;
  payment_mode?: 'pickup' | 'online';
  payment_status?: 'at_pickup' | 'pending' | 'paid' | 'cancelled' | 'expired';
  items: { product_id: number; name: string; quantity: number }[];
};
export type ShopPaymentAccount = { online_payments: boolean; vendor_id: string | null };
export type Session = { access_token: string; account: { id: number; full_name: string; role: 'shopkeeper' | 'customer' } };
const local = Platform.OS === 'android' ? 'http://10.0.2.2:8000' : 'http://localhost:8000';
const production = 'https://g4evoamal7.execute-api.ap-southeast-2.amazonaws.com';
const base = (process.env.EXPO_PUBLIC_API_URL || (__DEV__ ? local : production)).replace(/\/+$/, '');
const format = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
export const rupees = (value: number) => format.format(value);
export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'The request failed.';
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

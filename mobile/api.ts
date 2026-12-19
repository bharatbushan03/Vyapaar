export type Shop = { id: number; name: string; city: string };
export type CatalogProduct = { id: number; name: string; brand: string; category: string; price: number; unit: string; available: boolean };
export type Product = Omit<CatalogProduct, 'available' | 'price'> & { price: number | null; quantity: number | null };
export type Order = { id: string; shop_id: number; code: string; status: string; customer_name: string; total: number; items: { product_id: number; name: string; quantity: number }[] };
export type Session = { access_token: string; account: { id: number; full_name: string; role: 'shopkeeper' | 'customer' } };
const base = (process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:8000').replace(/\/+$/, '');
const format = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
export const rupees = (value: number) => format.format(value);
export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'The request failed.';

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
    throw new Error(message);
  }
  return data as T;
}

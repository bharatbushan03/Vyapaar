export type Shop = { id: number; name: string; city: string; is_public: boolean };
export type ShopRollup = Shop & {
  product_count: number; low_stock_count: number; customer_count: number;
  active_orders: number; sales_count: number; sales_revenue: number;
};
export type Session = { access_token: string; account: { id: number; full_name: string; role: 'platform_admin' | 'shopkeeper' } };
export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}
export type Product = { id: number; name: string; brand: string; category: string; unit: string; price: number | null; quantity: number | null; expiry_date: string | null; verified: boolean };
export type Order = {
  source?:'app'|'whatsapp'; pickup_at?:string|null; payment_status?:string;
  id: string; code: string; customer_name: string; status: string; total: number; created_at: string;
  items: { product_id: number; name: string; quantity: number; unit_price: number }[];
};

export type Summary = {
  pickup_waiting: number; pickup_ready: number; total_products: number; total_units: number;
  unverified_products: number; expiring_soon: number; total_customers: number; total_sales: number; sales_revenue: number;
};
export type Customer = { id: number; full_name: string; email: string; phone: string | null };
export type Sale = {
  id: number; transaction_ref: string; customer_name: string; product_name: string; quantity: number;
  total_amount: number; payment_method: string; status: string; purchased_at: string;
};
export type Draft = { id: number; status: string; draft: Partial<Product> & { review_notes?: string[] } };

const base = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/+$/, '');
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
export const rupees = (amount: number) => money.format(amount);
export const shortDate = (value: string) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const message = (error: unknown) => error instanceof Error ? error.message : 'The request could not be completed.';

export async function api<T>(path: string, options: RequestInit = {}, key?: string): Promise<T> {
  const headers = new Headers(options.headers);
  if (typeof options.body === 'string') headers.set('Content-Type', 'application/json');
  if (key) headers.set('Authorization', `Bearer ${key}`);
  const response = await fetch(`${base}/api/v1${path}`, { ...options, headers, cache: 'no-store' });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = data?.detail;
    const error = typeof detail === 'string' ? detail : Array.isArray(detail)
      ? detail.map(item => item.msg).join(' ') : `Request failed (${response.status}).`;
    throw new ApiError(error, response.status);
  }
  return data as T;
}

export const categoryStyle: Record<string, { icon: string; tone: string }> = {
  Produce: { icon: '🥬', tone: 'sage' },
  Fruit: { icon: '🍊', tone: 'peach' },
  Pantry: { icon: '🌾', tone: 'sand' },
  'Dairy & Eggs': { icon: '🥛', tone: 'sky' },
  Spices: { icon: '🌶️', tone: 'rose' },
  'Bakery & Snacks': { icon: '🥨', tone: 'sand' },
  Drinks: { icon: '🍵', tone: 'sage' },
  Household: { icon: '🧺', tone: 'sky' },
};

export const categoryLook = (category: string) => categoryStyle[category] || { icon: '🛍️', tone: 'sand' };


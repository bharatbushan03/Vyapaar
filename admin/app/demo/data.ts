import { ApiError } from '../../lib/api';
import type { api, Product, Session, Shop, ShopRollup, Summary } from '../../lib/api';
import { dateFor, seedApplications, seedShops } from './fixtures';
import type { DemoShop, Member } from './fixtures';

type ShopInput = Omit<Shop, 'id'>;
type ProductInput = Omit<Product, 'id' | 'verified'> & { shop_id: number; analysis_id?: number };
type MemberInput = { email: string; full_name?: string; password?: string };

function summaryFor({ products, customers, orders, sales, drafts }: DemoShop, expiryLimit: string): Summary {
  return {
    pickup_waiting: orders.filter(order => order.status === 'placed').length,
    pickup_ready: orders.filter(order => order.status === 'ready').length,
    total_products: products.length,
    total_units: products.reduce((total, product) => total + (product.quantity ?? 0), 0),
    unverified_products: drafts.filter(draft => draft.status === 'pending_review').length,
    expiring_soon: products.filter(product => product.expiry_date && product.expiry_date <= expiryLimit).length,
    total_customers: customers.length,
    total_sales: sales.length,
    sales_revenue: sales.reduce((total, sale) => total + sale.total_amount, 0),
  };
}

export function createDemoWorkspace() {
  const today = Math.floor((Date.now() + 19_800_000) / 86_400_000); // India calendar date.
  const expiryLimit = dateFor(today + 7);
  const records = seedShops(today);
  const applications = seedApplications();
  let nextShopId = records.length + 1;
  let nextProductId = 1000;
  let nextMemberId = 100;

  const session: Session = {
    access_token: 'demo', account: { id: 0, full_name: 'Demo Admin', role: 'platform_admin' },
  };

  const shops = () => records.map(record => record.shop)
    .sort((first, second) => first.name.localeCompare(second.name));

  function findShop(id: number) {
    const match = records.find(record => record.shop.id === id);
    if (!match) throw new ApiError('Demo shop not found.', 404);
    return match;
  }

  function saveShop(input: ShopInput, id?: number) {
    const fields = { name: input.name.trim(), city: input.city.trim(), is_public: input.is_public };
    if (fields.name.length < 2 || fields.city.length < 2) throw new ApiError('Enter a shop name and city.', 422);
    if (id !== undefined) {
      const record = findShop(id);
      record.shop = { id, ...fields };
      return record;
    }
    const record: DemoShop = {
      shop: { id: nextShopId++, ...fields }, products: [], customers: [], sales: [], orders: [], drafts: [], members: [],
    };
    records.push(record);
    return record;
  }

  function rollups(): ShopRollup[] {
    return shops().map(shop => {
      const record = findShop(shop.id);
      const summary = summaryFor(record, expiryLimit);
      return {
        ...shop, product_count: summary.total_products,
        low_stock_count: record.products.filter(product => product.quantity !== null && product.quantity <= 5).length,
        customer_count: summary.total_customers, active_orders: summary.pickup_waiting + summary.pickup_ready,
        sales_count: summary.total_sales, sales_revenue: summary.sales_revenue,
      };
    });
  }

  function activity(days: number) {
    const transactions = records.flatMap(({ shop, sales }) => sales.map(sale => ({
      id: sale.id, reference: sale.transaction_ref, shop_id: shop.id, shop_name: shop.name,
      product_name: sale.product_name, amount: sale.total_amount, status: sale.status, purchased_at: sale.purchased_at,
    })));
    const daily = new Map<string, { revenue: number; sales_count: number }>();
    for (const transaction of transactions) {
      const date = transaction.purchased_at.slice(0, 10);
      const totals = daily.get(date) ?? { revenue: 0, sales_count: 0 };
      totals.revenue += transaction.amount;
      totals.sales_count += 1;
      daily.set(date, totals);
    }
    const timeline = Array.from({ length: days * 2 }, (_, index) => {
      const date = dateFor(today - days * 2 + 1 + index);
      return { date, ...(daily.get(date) ?? { revenue: 0, sales_count: 0 }) };
    });

    return {
      days, sales: timeline.slice(days),
      previous_revenue: timeline.slice(0, days).reduce((sum, day) => sum + day.revenue, 0),
      pickup_shops: records.map(record => {
        const { id, name, city } = record.shop;
        return {
          id, name, city, placed: record.orders.filter(order => order.status === 'placed').length,
          ready: record.orders.filter(order => order.status === 'ready').length,
        };
      }).filter(shop => shop.placed + shop.ready > 0)
        .sort((first, second) => (second.placed + second.ready) - (first.placed + first.ready) || first.name.localeCompare(second.name)),
      transactions: transactions.sort((first, second) =>
        second.purchased_at.localeCompare(first.purchased_at) || second.id - first.id).slice(0, 8),
    };
  }

  function saveProduct(record: DemoShop, input: ProductInput, productId?: number) {
    const { shop_id, analysis_id, ...fields } = input;
    if (!fields.name.trim()) throw new ApiError('Enter a product name.', 422);
    const product: Product = { ...fields, id: productId ?? nextProductId++, name: fields.name.trim(), verified: true };
    if (productId === undefined) record.products = [product, ...record.products];
    else record.products = record.products.map(item => item.id === productId ? product : item);
    if (analysis_id !== undefined) {
      record.drafts = record.drafts.map(draft => draft.id === analysis_id ? { ...draft, status: 'verified' } : draft);
    }
    return product;
  }

  function grantMember(record: DemoShop, input: MemberInput) {
    const email = input.email.trim().toLowerCase();
    if (record.members.some(member => member.email === email)) return;
    const existing = records.flatMap(shop => shop.members).find(member => member.email === email);
    if (!existing && (!input.full_name?.trim() || (input.password?.length ?? 0) < 12)) {
      throw new ApiError('Enter a name and initial password for a new demo shopkeeper.', 422);
    }
    const member: Member = existing ?? { id: nextMemberId++, full_name: input.full_name!.trim(), email };
    record.members = [...record.members, member];
  }

  function dispatch(path: string, options: RequestInit) {
    const url = new URL(path, 'https://demo.example');
    const route = url.pathname;
    const method = options.method ?? 'GET';
    const search = url.searchParams;
    const body = <T,>() => JSON.parse(String(options.body)) as T;

    if (method === 'GET') {
      if (route === '/shops') return shops();
      if (route === '/platform/overview') return rollups();
      if (route === '/platform/activity') return activity(Number(search.get('days') ?? 30));
      if (route === '/platform/shop-applications') return [...applications];
      if (search.has('shop_id')) {
        const record = findShop(Number(search.get('shop_id')));
        const offset = Number(search.get('offset') ?? 0);
        const page = <T,>(items: T[]) => items.slice(offset, offset + Number(search.get('limit') ?? items.length));
        if (route === '/dashboard/summary') return summaryFor(record, expiryLimit);
        if (route === '/products') return record.products;
        if (route === '/customers') return page(record.customers);
        if (route === '/transactions') return page(record.sales);
        if (route === '/ai/analyses') return record.drafts;
        if (route === '/orders') {
          const status = search.get('status');
          return page(record.orders.filter(order => !status || (status === 'active'
            ? order.status === 'placed' || order.status === 'ready'
            : order.status === status)));
        }
      }
    }

    if (method === 'POST' && route === '/platform/shops') return saveShop(body<ShopInput>()).shop;
    const shopRoute = route.match(/^\/shops\/(\d+)$/);
    if (method === 'PUT' && shopRoute) return saveShop(body<ShopInput>(), Number(shopRoute[1])).shop;

    if (method === 'POST' && route === '/products/verify') {
      const input = body<ProductInput>();
      return saveProduct(findShop(input.shop_id), input);
    }
    const productRoute = route.match(/^\/products\/(\d+)$/);
    if (productRoute && (method === 'PATCH' || method === 'DELETE')) {
      const productId = Number(productRoute[1]);
      if (method === 'PATCH') {
        const input = body<ProductInput>();
        return saveProduct(findShop(input.shop_id), input, productId);
      }
      const record = findShop(Number(search.get('shop_id')));
      record.products = record.products.filter(product => product.id !== productId);
      return;
    }

    const memberRoute = route.match(/^\/platform\/shops\/(\d+)\/members(?:\/(\d+))?$/);
    if (memberRoute) {
      const record = findShop(Number(memberRoute[1]));
      if (method === 'GET') return record.members;
      if (method === 'POST') return grantMember(record, body<MemberInput>());
      if (method === 'DELETE') {
        record.members = record.members.filter(member => member.id !== Number(memberRoute[2]));
        return;
      }
    }

    const applicationRoute = route.match(/^\/platform\/shop-applications\/(\d+)\/approve$/);
    if (method === 'POST' && applicationRoute) {
      const index = applications.findIndex(application => application.id === Number(applicationRoute[1]));
      if (index === -1) throw new ApiError('Demo application not found.', 404);
      const [application] = applications.splice(index, 1);
      const record = saveShop({ name: application.shop_name, city: application.city, is_public: false });
      record.members = [{ id: nextMemberId++, full_name: application.full_name, email: application.email }];
      return;
    }

    throw new ApiError('This action is unavailable in the demo.', 404);
  }

  const request: typeof api = async <T,>(path: string, options: RequestInit = {}) => {
    options.signal?.throwIfAborted();
    return dispatch(path, options) as T;
  };

  return { session, shops: shops(), request };
}

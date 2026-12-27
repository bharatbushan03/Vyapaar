'use client';

import { useEffect, useState } from 'react';
import { api, message, rupees, ShopRollup } from '../lib/api';
import { Metric, SalesPlot } from './sales-display';

const periods = [7, 30, 90] as const;
type Period = typeof periods[number];
type SalesDay = { date: string; revenue: number; sales_count: number };
type PickupShop = { id: number; name: string; city: string; placed: number; ready: number };
type RecentSale = {
  id: number; reference: string; shop_id: number; shop_name: string; product_name: string;
  amount: number; status: string; purchased_at: string;
};
type Activity = {
  days: Period; sales: SalesDay[]; previous_revenue: number; pickup_shops: PickupShop[]; transactions: RecentSale[];
};
type Destination = 'Overview' | 'Transactions' | 'Pickup orders';

const integer = new Intl.NumberFormat('en-IN');
const indiaDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const inIndia = (value: string) => indiaDate.format(new Date(/(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? value : value + 'Z'));

export default function PlatformOverview({ request, token, revision, openDirectory, openShop }: {
  request: typeof api; token: string; revision: number; openDirectory: () => void; openShop: (id: number, section?: Destination) => void;
}) {
  const [days, setDays] = useState<Period>(30);
  const [refresh, setRefresh] = useState(0);
  const [shops, setShops] = useState<ShopRollup[]>();
  const [activity, setActivity] = useState<Activity>();
  const [shopError, setShopError] = useState('');
  const [activityError, setActivityError] = useState('');
  const [loading, setLoading] = useState(true);
  const [shopsLoading, setShopsLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setShopError('');
    setShopsLoading(true);
    request<ShopRollup[]>('/platform/overview', { signal: controller.signal }, token)
      .then(data => { if (!controller.signal.aborted) setShops(data); })
      .catch(failure => { if (!controller.signal.aborted) setShopError(message(failure)); })
      .finally(() => { if (!controller.signal.aborted) setShopsLoading(false); });
    return () => controller.abort();
  }, [request, token, revision, refresh]);

  useEffect(() => {
    const controller = new AbortController();
    setActivityError('');
    setLoading(true);
    request<Activity>(`/platform/activity?days=${days}`, { signal: controller.signal }, token)
      .then(data => { if (!controller.signal.aborted) setActivity(data); })
      .catch(failure => { if (!controller.signal.aborted) setActivityError(message(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [days, request, token, revision, refresh]);

  const revenue = activity?.sales.reduce((sum, day) => sum + day.revenue, 0) ?? 0;
  const salesCount = activity?.sales.reduce((sum, day) => sum + day.sales_count, 0) ?? 0;
  const previousRevenue = activity?.previous_revenue ?? 0;
  const delta = previousRevenue > 0 ? ((revenue - previousRevenue) / previousRevenue) * 100 : null;
  const waiting = activity?.pickup_shops.reduce((sum, shop) => sum + shop.placed, 0) ?? 0;
  const ready = activity?.pickup_shops.reduce((sum, shop) => sum + shop.ready, 0) ?? 0;
  const totalPickups = waiting + ready;
  const stockAlerts = shops?.reduce((sum, shop) => sum + shop.low_stock_count, 0) ?? 0;
  const published = shops?.filter(shop => shop.is_public).length ?? 0;
  const customers = shops?.reduce((sum, shop) => sum + shop.customer_count, 0) ?? 0;
  const directoryTitle = shops ? `${published} published · ${shops.length - published} hidden` : 'Mobile catalog visibility';

  return <div className="platform-overview">
    <header className="platform-heading">
      <div><span className="platform-context"><span /> All shops</span><h1>Platform overview</h1>
        <p>Sales, pickups, and inventory across your shops.</p></div>
      <div className="platform-heading-actions">
        <button className="button outline" disabled={loading || shopsLoading} onClick={() => setRefresh(value => value + 1)}>↻ Refresh</button>
        <button className="button primary" onClick={openDirectory}>Manage shops <span aria-hidden="true">→</span></button>
      </div>
    </header>
    {shopError && <p className="notice error" role="alert">Shop totals could not load. {shopError}</p>}
    {activityError && <p className="notice error" role="alert">Activity could not load. {activityError}</p>}
    <section className="platform-metrics" aria-label="Platform totals">
      <Metric label="Completed sales" value={activity ? rupees(revenue) : '—'} glyph="↗" tone="fern"
        detail={activity ? `${integer.format(salesCount)} sale lines · ${activity.days} days` : 'Completed transaction revenue'} />
      <Metric label="Shops" value={shops ? integer.format(shops.length) : '—'} glyph="▦" tone="mint"
        detail={directoryTitle} />
      <Metric label="Active pickups" value={activity ? integer.format(totalPickups) : '—'} glyph="▣" tone="amber"
        detail={activity ? `${waiting} awaiting prep · ${ready} ready` : 'Current pickup queue'} />
      <Metric label="Customer records" value={shops ? integer.format(customers) : '—'} glyph="♙" tone="blue"
        detail="Across all shops" />
    </section>

    <div className="platform-analytics">
      <section className="surface platform-sales" aria-labelledby="sales-activity-title" aria-busy={loading}>
        <div className="platform-panel-heading">
          <div><h2 id="sales-activity-title">Sales activity</h2><p>Completed sales · India time</p></div>
          <div className="period-switch" role="group" aria-label="Sales period">
            {periods.map(period => <button key={period} aria-label={`Last ${period} days`} aria-pressed={days === period} onClick={() => setDays(period)}>{period}D</button>)}
          </div>
        </div>
        {activity && <div className="sales-insight">
          <strong>{rupees(revenue)}</strong>
          {delta !== null && <span className={`sales-delta ${delta < 0 ? 'negative' : ''}`}>
            {delta > 0 ? '+' : ''}{delta.toFixed(1)}%
          </span>}
          <small>{delta === null ? 'No sales in the preceding period' : `vs. preceding ${activity.days} days`}</small>
        </div>}
        {activity ? <SalesPlot key={activity.days} points={activity.sales} /> : <div className="graph-placeholder">{loading ? 'Loading sales…' : 'No sales activity available.'}</div>}
      </section>
      <section className="surface platform-operations" aria-labelledby="pickup-title">
        <div className="platform-panel-heading"><div><h2 id="pickup-title">Pickup operations</h2><p>Current workload across shops</p></div></div>
        {activity ? <>
          <div className="pickup-totals">
            <div><span><i className="pickup-dot waiting" /> Awaiting prep</span><strong>{waiting}</strong></div>
            <div><span><i className="pickup-dot ready" /> Ready for pickup</span><strong>{ready}</strong></div>
          </div>
          <div className="pickup-meter" aria-hidden="true">{totalPickups > 0 && <>
            <span className="waiting" style={{ width: `${waiting * 100 / totalPickups}%` }} />
            <span className="ready" style={{ width: `${ready * 100 / totalPickups}%` }} />
          </>}</div>
          {activity.pickup_shops.length ? <ul className="pickup-list" aria-label="Shops with active pickups">
            {activity.pickup_shops.slice(0, 4).map(shop => <li key={shop.id}><button onClick={() => openShop(shop.id, 'Pickup orders')}>
              <div><strong>{shop.name}</strong><small>{shop.city}</small></div>
              <span>{shop.placed + shop.ready} <span aria-hidden="true">›</span></span>
            </button></li>)}
          </ul> : <p className="empty-note">No shops have active pickups.</p>}
        </> : <p className="empty-note">{loading ? 'Loading pickup queue…' : 'Pickup activity is unavailable.'}</p>}
        <div className="stock-watch">
          <div><strong>Stock watch</strong><small>{shops ? `${integer.format(stockAlerts)} active products with 5 or fewer units` : 'Low-stock totals across shops'}</small></div>
          <button className="text-button" onClick={openDirectory}>View shops <span aria-hidden="true">→</span></button>
        </div>
      </section>
    </div>

    <section className="surface platform-recent" aria-labelledby="recent-title">
      <div className="platform-panel-heading"><div><h2 id="recent-title">Recent transactions</h2><p>Latest entries across all shops</p></div></div>
      {activity?.transactions.length ? <div className="table-scroll" role="region" aria-label="Recent transaction list" tabIndex={0}>
        <table><thead><tr><th scope="col">Transaction</th><th scope="col">Shop</th><th scope="col">Date</th><th scope="col">Status</th><th scope="col">Amount</th></tr></thead>
          <tbody>{activity.transactions.map(transaction => <tr key={transaction.id}>
            <td><strong>{transaction.product_name}</strong><small>{transaction.reference}</small></td>
            <td><button className="text-button" onClick={() => openShop(transaction.shop_id, 'Transactions')}>{transaction.shop_name} <span aria-hidden="true">↗</span></button></td>
            <td>{inIndia(transaction.purchased_at)}</td>
            <td><span className={`badge badge-${transaction.status.replace(/[^a-z_]/g, '')}`}>{transaction.status.replaceAll('_', ' ')}</span></td>
            <td><strong>{rupees(transaction.amount)}</strong></td>
          </tr>)}</tbody>
        </table>
      </div> : <p className="empty-note">{loading ? 'Loading transactions…' : 'No recent transactions available.'}</p>}
    </section>
  </div>;
}

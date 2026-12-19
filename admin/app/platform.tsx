'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { api, message, rupees, ShopRollup } from '../lib/api';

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
const axisMoney = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });
const indiaDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const calendarDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const onDay = (date: string) => calendarDate.format(new Date(date));
const inIndia = (value: string) => indiaDate.format(new Date(/(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? value : value + 'Z'));

export default function PlatformOverview({ token, revision, openDirectory, openShop }: {
  token: string; revision: number; openDirectory: () => void; openShop: (id: number, section?: Destination) => void;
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
    api<ShopRollup[]>('/platform/overview', { signal: controller.signal }, token)
      .then(data => { if (!controller.signal.aborted) setShops(data); })
      .catch(failure => { if (!controller.signal.aborted) setShopError(message(failure)); })
      .finally(() => { if (!controller.signal.aborted) setShopsLoading(false); });
    return () => controller.abort();
  }, [token, revision, refresh]);

  useEffect(() => {
    const controller = new AbortController();
    setActivityError('');
    setLoading(true);
    api<Activity>(`/platform/activity?days=${days}`, { signal: controller.signal }, token)
      .then(data => { if (!controller.signal.aborted) setActivity(data); })
      .catch(failure => { if (!controller.signal.aborted) setActivityError(message(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [days, token, revision, refresh]);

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

function Metric({ label, value, glyph, tone, detail }: { label: string; value: string; glyph: string; tone: string; detail: string }) {
  return <div className="platform-metric">
    <div><span>{label}</span><span className={`platform-glyph ${tone}`} aria-hidden="true">{glyph}</span></div>
    <strong>{value}</strong><small>{detail}</small>
  </div>;
}

function SalesPlot({ points }: { points: SalesDay[] }) {
  const step = Math.ceil(points.length / 30);
  const buckets = useMemo(() => {
    const result = [];
    for (let start = 0; start < points.length; start += step) {
      const group = points.slice(start, start + step);
      const first = group[0].date;
      const last = group[group.length - 1].date;
      result.push({
        first, last, revenue: group.reduce((sum, day) => sum + day.revenue, 0),
        count: group.reduce((sum, day) => sum + day.sales_count, 0),
      });
    }
    return result;
  }, [points, step]);
  const [selection, setSelection] = useState<number>();
  const barRefs = useRef<(HTMLButtonElement | null)[]>([]);
  if (!buckets.length) return <div className="graph-placeholder">No days in this period.</div>;

  const latestSale = buckets.findLastIndex(day => day.count > 0);
  const activeIndex = selection ?? (latestSale >= 0 ? latestSale : buckets.length - 1);
  const active = buckets[Math.min(activeIndex, buckets.length - 1)];
  const max = Math.max(1, ...buckets.map(day => day.revenue));
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const ceiling = Math.ceil(max / magnitude) * magnitude;
  const label = (day: typeof active) => day.first === day.last ? onDay(day.first) : `${onDay(day.first)} – ${onDay(day.last)}`;

  return <div className="plot">
    <div className="plot-caption" id="sales-bar-detail" aria-live="polite">
      <span>{label(active)}</span><strong>{rupees(active.revenue)}</strong><small>{integer.format(active.count)} sale {active.count === 1 ? 'line' : 'lines'}</small>
    </div>
    <div className="plot-layout">
      <div className="plot-scale" aria-hidden="true">{[ceiling, ceiling * 2 / 3, ceiling / 3, 0].map(value =>
        <span key={value}>{axisMoney.format(value)}</span>)}</div>
      <div className="plot-inner">
        <div className="plot-bars" role="group" aria-label={step === 1 ? 'Daily sales bars' : `Sales grouped in intervals of up to ${step} days`} aria-describedby="sales-bar-detail">
          <div className="plot-gridlines" aria-hidden="true"><i /><i /><i /><i /></div>
          {buckets.map((day, index) => <button key={day.first} ref={element => { barRefs.current[index] = element; }}
            className={index === activeIndex ? 'active' : ''} aria-pressed={index === activeIndex} tabIndex={index === activeIndex ? 0 : -1}
            aria-label={`${label(day)}, ${rupees(day.revenue)}, ${day.count} sale lines`} title={`${label(day)} · ${rupees(day.revenue)}`}
            onClick={() => setSelection(index)}
            onKeyDown={event => {
              const keys: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: buckets.length - 1 };
              const next = keys[event.key];
              if (next === undefined) return;
              event.preventDefault();
              const target = Math.min(buckets.length - 1, Math.max(0, next));
              setSelection(target); barRefs.current[target]?.focus();
            }}><i style={{ height: `${day.revenue * 100 / ceiling}%` }} /></button>)}
        </div>
        <div className="plot-dates" aria-hidden="true"><span>{onDay(buckets[0].first)}</span>
          <span>{onDay(buckets[Math.floor(buckets.length / 2)].first)}</span><span>{onDay(buckets[buckets.length - 1].last)}</span></div>
      </div>
    </div>
  </div>;
}

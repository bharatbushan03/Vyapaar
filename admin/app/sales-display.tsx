'use client';

import { useMemo, useRef, useState } from 'react';
import { rupees } from '../lib/api';

type SalesDay = { date: string; revenue: number; sales_count: number };
const integer = new Intl.NumberFormat('en-IN');
const axisMoney = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });
const calendarDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const onDay = (date: string) => calendarDate.format(new Date(date));

export function Metric({ label, value, glyph, tone, detail }: { label: string; value: string; glyph: string; tone: string; detail: string }) {
  return <div className="platform-metric">
    <div><span>{label}</span><span className={`platform-glyph ${tone}`} aria-hidden="true">{glyph}</span></div>
    <strong>{value}</strong><small>{detail}</small>
  </div>;
}

export function SalesPlot({ points }: { points: SalesDay[] }) {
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

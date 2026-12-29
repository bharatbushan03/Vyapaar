'use client';
import { useState } from 'react';
import { Icon } from '../icons';

const views = [
  {
    label: 'Catalogue',
    summary: 'Products for pickup',
    rows: [
      ['Bread', '1 loaf', '₹40'],
      ['Potatoes', '1 kg', '₹30'],
      ['Milk', '1 litre', '₹55'],
    ],
  },
  {
    label: 'Stock',
    summary: 'Stock on hand',
    rows: [
      ['Bread', 'Low stock', '3 loaves'],
      ['Potatoes', 'In stock', '12 kg'],
      ['Milk', 'In stock', '8 litres'],
    ],
  },
  {
    label: 'Pickups',
    summary: 'Today’s pickup queue',
    rows: [
      ['Asha', '2 items', 'Ready'],
      ['Kabir', '4 items', 'Packing'],
      ['Riya', '3 items', 'Collected'],
    ],
  },
];
const items = ['bread', 'potato', 'glass_of_milk'];
export default function FeatureStudio() {
  const [active, setActive] = useState(0);
  const view = views[active];
  return (
    <div className="feature-studio">
      <div className="studio-sheet">
        <div className="inline-row">
          <b>
            <Icon name="shop" size={20} />
            Green Basket Mart
          </b>
          <small>Sample</small>
        </div>
        <div className="studio-tabs" role="group" aria-label="Preview shop tools">
          {views.map(({ label }, i) => (
            <button key={label} onClick={() => setActive(i)} aria-pressed={active === i}>
              {label}
            </button>
          ))}
        </div>
        <div aria-live="polite" aria-atomic="true">
          <h3>{view.summary}</h3>
          {view.rows.map(([name, unit, value], i) => (
            <div className="studio-item" key={name}>
              {active !== 2 ? <img src={'/examples/' + items[i] + '.webp'} alt="" /> : <span>{name[0]}</span>}
              <b>{name}</b>
              <small>{unit}</small>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

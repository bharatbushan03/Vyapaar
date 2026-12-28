'use client';

import { useEffect, useState } from 'react';
import { Action, Intro, Site } from '../market';
import { Icon } from '../icons';
const plans = [
  [
    'Starter',
    'My first shop',
    'Start taking pickup orders.',
    ['Shareable storefront', 'Stock and prices', 'Pickup orders'],
  ],
  [
    'Growth',
    'A busier shop',
    'Plan stock and track repeat sales.',
    ['Everything in Starter', 'Sales reports', 'Catalogue review tools'],
  ],
  [
    'Business',
    'Several shops',
    'Coordinate staff across locations.',
    ['Everything in Growth', 'Shop access controls', 'Multi-shop reporting'],
  ],
] as const;
export default function Pricing() {
  const [pick, choose] = useState(0);
  useEffect(() => {
    const syncPlan = () => {
      const index = plans.findIndex(([name]) => name.toLowerCase() === location.hash.slice(1));
      if (index >= 0) choose(index);
    };
    syncPlan();
    window.addEventListener('hashchange', syncPlan);
    return () => window.removeEventListener('hashchange', syncPlan);
  }, []);
  return (
    <Site theme="plans">
      <section className="market-wrap page-block pricing">
        <Intro title="Find your" accent="starting point." />
        <div className="choices" role="group" aria-label="Business size">
          {plans.map(([name, title], i) => (
            <button
              key={name}
              aria-pressed={pick === i}
              onClick={() => {
                choose(i);
                history.replaceState(history.state, '', '#' + name.toLowerCase());
              }}
            >
              {title}
            </button>
          ))}
        </div>
        <div className="plans">
          {plans.map(([name, , body, items], i) => (
            <article key={name} id={name.toLowerCase()} className={pick === i ? 'recommend' : ''}>
              <div className="ticket-header">
                <Icon name={i === 0 ? 'shop' : i === 1 ? 'chart' : 'people'} size={25} />
                <span className="eyebrow">{pick === i ? 'Suggested fit' : 'Plan preview'}</span>
              </div>
              <h2>{name}</h2>
              <p>{body}</p>
              <ul>
                {items.map((item) => (
                  <li key={item}>
                    <Icon name="check" size={17} />
                    {item}
                  </li>
                ))}
              </ul>
              <Action light href={'/support?plan=' + name}>
                Ask about {name}
              </Action>
            </article>
          ))}
        </div>
        <p className="plan-note">Prices are still being finalised. No subscription payments are collected.</p>
        <div className="invitation">
          <h2>Curious how it works?</h2>
          <Action href="/demo">Open the demo</Action>
        </div>
      </section>
    </Site>
  );
}

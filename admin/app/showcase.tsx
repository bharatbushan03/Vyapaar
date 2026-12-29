'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Icon } from './icons';

const photos = [
  ['merchant', 'A grocer behind a counter full of fresh produce'],
  ['florist', 'A florist preparing a bundle of marigolds at her counter'],
  ['baker', 'A baker with a freshly baked loaf on his counter'],
] as const;

export function Portrait() {
  const [photo, setPhoto] = useState(0);
  const area = useRef<HTMLDivElement>(null);
  return (
    <div
      className="portrait"
      ref={area}
      role="region"
      aria-label="Neighbourhood shop gallery with example sales and orders"
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const box = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--yaw', ((e.clientX - box.left) / box.width - 0.5) * 7 + 'deg');
        e.currentTarget.style.setProperty('--pitch', ((e.clientY - box.top) / box.height - 0.5) * -6 + 'deg');
      }}
      onPointerLeave={() => {
        area.current?.style.removeProperty('--pitch');
        area.current?.style.removeProperty('--yaw');
      }}
    >
      <div className="photo-tilt">
        <div className="hero-shot">
          {photos.map(([name, alt], i) => (
            <img
              key={name}
              alt={alt}
              aria-hidden={photo !== i}
              className={photo === i ? 'selected' : ''}
              src={'/market/' + name + '.webp'}
              fetchPriority={i === 0 ? 'high' : 'low'}
            />
          ))}
        </div>
        <div className="mini-order">
          <span>
            <Icon name="bag" size={23} />
          </span>
          <div>
            <small>New pickup order</small>
            <b>
              ₹480 <i>·</i> 6 items
            </b>
          </div>
          <Icon name="check" size={17} />
        </div>
        <div className="mini-sales">
          <small>Today’s sales</small>
          <b>₹12,840</b>
          <svg width="136" height="43" viewBox="0 0 136 43" aria-hidden="true">
            <defs>
              <linearGradient id="trend" x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="#8ACD8D" />
                <stop offset="1" stopColor="#fff" />
              </linearGradient>
            </defs>
            <path d="M2 34 18 26 28 29 43 13 60 20 79 9 97 17 113 10 133 3V43H2Z" fill="url(#trend)" />
            <path
              d="M2 34 18 26 28 29 43 13 60 20 79 9 97 17 113 10 133 3"
              fill="none"
              stroke="#257853"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
      <svg
        className="rays"
        aria-hidden="true"
        viewBox="0 0 88 86"
        fill="none"
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
      >
        <path d="M10 50Q12 29 10 7M34 59Q44 38 60 21M48 78Q64 70 83 68" />
      </svg>
      <div className="shot-controls">
        {photos.map(([name, alt], i) => (
          <button
            key={name}
            onClick={() => setPhoto(i)}
            aria-label={'Show photo ' + (i + 1) + '. ' + alt}
            aria-pressed={photo === i}
          >
            <span />
          </button>
        ))}
      </div>
    </div>
  );
}

const steps = [
  ['Build a basket', 'Choose how many loaves Asha needs. The total changes as you go.', 'Place pickup order'],
  ['Pack the order', 'The bread and potatoes are reserved. Mark the bag ready to notify Asha.', 'Mark ready'],
  [
    'Match the code',
    'Asha shows pickup code VY-042. Record her cash payment at the counter.',
    'Collect payment',
  ],
  [
    'Check the sale',
    'The pickup is complete. The ledger records bread and potatoes as separate sale lines.',
    'Try another order',
  ],
];
export function PickupPreview() {
  const [stage, setStage] = useState(0);
  const [qty, setQty] = useState(2);
  const total = qty * 40 + 30;
  function reset() {
    setStage(0);
    setQty(2);
  }
  return (
    <section className="preview-band" id="preview">
      <div className="market-wrap demo-split">
        <div>
          <h2>
            From basket <em>to pickup.</em>
          </h2>
          <Link className="ink-link" href="/demo">
            Explore the full dashboard <Icon name="rise" size={18} />
          </Link>
        </div>
        <div className="sample">
          <div className="inline-row">
            <span className="eyebrow">Sample order · VY-042</span>
            <button type="button" className="reset-demo" aria-label="Reset order" onClick={reset}>
              <Icon name="reset" />
            </button>
          </div>
          <div className="sample-progress" aria-hidden="true">
            {steps.map(([title], i) => (
              <i key={title} className={i <= stage ? 'lit' : ''} />
            ))}
          </div>
          <div aria-live="polite" aria-atomic="true" className="sample-guide">
            <h3>{steps[stage][0]}</h3>
            <p>{steps[stage][1]}</p>
          </div>
          <div className="sample-line">
            <img src="/examples/bread.webp" alt="" />
            <div>
              Bread<small>{stage ? qty + ' × ₹40' : '₹40 per loaf'}</small>
            </div>
            {!stage && (
              <div className="stepper">
                <button aria-label="Remove a loaf" disabled={qty === 1} onClick={() => setQty(qty - 1)}>
                  −
                </button>
                {qty}
                <button aria-label="Add a loaf" disabled={qty === 5} onClick={() => setQty(qty + 1)}>
                  +
                </button>
              </div>
            )}
            <b>₹{40 * qty}</b>
          </div>
          <div className="sample-line">
            <img src="/examples/potato.webp" alt="" />
            <div>
              Potatoes<small>1 kg</small>
            </div>
            <b>₹30</b>
          </div>
          <div className="inline-row sample-total" aria-live="polite">
            {stage === 3 ? 'Paid in cash' : 'Total'} <strong>₹{total}</strong>
          </div>
          <button
            type="button"
            className="market-btn"
            onClick={() => (stage === 3 ? reset() : setStage(stage + 1))}
          >
            {steps[stage][2]}
            <Icon name={stage === 3 ? 'reset' : 'arrow'} />
          </button>
          {stage === 3 && (
            <div className="burst" aria-hidden="true">
              {Array.from({ length: 28 }, (_, i) => (
                <i
                  key={i}
                  style={{ transform: 'rotate(' + i * 137.5 + 'deg) translateY(-' + (65 + i * 3) + 'px)' }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

const panels = [
  ['stocking', 'Stock the shop', 'Add products by hand or verify details from a label photo.', 'inventory'],
  [
    'catalogue',
    'Publish a catalogue',
    'Show your prices and units on a link customers can share.',
    'storefront',
  ],
  ['packing', 'Prepare pickups', 'Review requests, pack the basket and record payment.', 'orders'],
];
export function PhotoAccordion() {
  const [selected, setSelected] = useState(0);
  return (
    <div className="photo-accordion">
      {panels.map(([image, title, copy, id], i) => (
        <div className={i === selected ? 'wide' : ''} key={id}>
          <img src={'/market/' + image + '.webp'} alt="" loading="lazy" />
          <button onClick={() => setSelected(i)} aria-expanded={i === selected} aria-label={title}>
            <span>0{i + 1}</span>
            <b>{title}</b>
          </button>
          {selected === i && (
            <div>
              <h3>{title}</h3>
              <p>{copy}</p>
              <Link href={'/features#' + id}>
                Explore feature <Icon name="rise" size={17} />
              </Link>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

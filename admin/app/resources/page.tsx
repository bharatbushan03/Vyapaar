'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Intro, Site } from '../market';
import { Icon } from '../icons';
import { guides } from './guides';

export default function Resources() {
  const [term, setTerm] = useState('');
  const results = guides.filter((g) =>
    [g.label, g.title, g.summary, ...g.sections.flat()]
      .join(' ')
      .toLowerCase()
      .includes(term.trim().toLowerCase())
  );
  return (
    <Site theme="library">
      <div className="market-wrap page-block">
        <div className="library-head">
          <Intro title="A shopkeeper’s" accent="handbook.">
            <label className="finder">
              <Icon name="search" />
              <input
                type="search"
                aria-label="Search resources"
                placeholder="Search guides, orders, payments…"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
              />
            </label>
          </Intro>
          <div className="manuals" aria-hidden="true">
            <span>
              <Icon name="shop" />
              Store setup
            </span>
            <span>
              <Icon name="box" />
              Inventory
            </span>
            <span>
              <Icon name="book" />
              Daily operations
            </span>
          </div>
        </div>
        <section className="library" aria-label="Guide results">
          {results.map((g) => (
            <Link key={g.slug} href={'/resources/' + g.slug} className={'book-card ' + g.slug}>
              <div className="inline-row">
                <span className="tile-icon">
                  <Icon name={g.icon} size={25} />
                </span>
                <Icon name="rise" />
              </div>
              <small>{g.label}</small>
              <h3>{g.title}</h3>
              <p>{g.summary}</p>
            </Link>
          ))}
          {!results.length && (
            <div role="status">
              <p>No matching guides.</p>
              <button className="ink-link" onClick={() => setTerm('')}>
                Clear search
              </button>
            </div>
          )}
        </section>
      </div>
    </Site>
  );
}

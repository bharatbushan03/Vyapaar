import Link from 'next/link';
import { Action, NextStep, Site } from './market';
import { Icon } from './icons';
import { PhotoAccordion, PickupPreview, Portrait } from './showcase';

export const metadata = { title: 'Vyapaar — Online storefronts for neighbourhood shops' };
const shortcuts = [
  ['shop', 'Online storefront', 'storefront'],
  ['box', 'Inventory', 'inventory'],
  ['chat', 'WhatsApp orders', 'whatsapp'],
  ['bag', 'Local pickup', 'orders'],
  ['chart', 'Sales reports', 'sales'],
] as const;

export default function Home() {
  return (
    <Site>
      <section className="market-wrap main-hero">
        <div className="hero-message">
          <h1>
            Your shop,
            <br />
            <em>
              a tap away.
              <svg aria-hidden="true" viewBox="0 0 390 23" preserveAspectRatio="none">
                <path
                  d="M5 18Q150 -5 385 12Q247 7 68 21"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
              </svg>
            </em>
          </h1>
          <div className="market-actions">
            <Action href="/register">Create your store</Action>
            <Link className="market-btn secondary" href="#preview">
              <Icon name="play" />
              Try the preview
            </Link>
          </div>
        </div>
        <Portrait />
      </section>
      <div className="benefits">
        <nav className="market-wrap" aria-label="Shop tools">
          {shortcuts.map(([icon, title, id]) => (
            <Link href={'/features#' + id} key={id}>
              <Icon name={icon} size={24} />
              {title}
            </Link>
          ))}
        </nav>
      </div>
      <section className="market-wrap block">
        <div className="row-title">
          <h2>
            A day <em>at the shop.</em>
          </h2>
          <Link href="/features" className="ink-link">
            See all features <Icon name="arrow" />
          </Link>
        </div>
        <PhotoAccordion />
      </section>
      <PickupPreview />
      <NextStep />
    </Site>
  );
}

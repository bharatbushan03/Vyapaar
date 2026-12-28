import Link from 'next/link';
import { Action, NextStep, Site } from '../market';
import FeatureStudio from './feature-studio';
import { Icon } from '../icons';
import { PickupPreview } from '../showcase';
export const metadata = { title: 'Storefront, inventory and pickup tools · Vyapaar' };
const tools = [
  [
    'storefront',
    'shop',
    'Online storefront',
    'Publish products with pack sizes, prices and availability. Share your shop link or let shoppers find your pickup point on the Android map.',
    'Share your shop',
    '/resources/getting-started',
  ],
  [
    'inventory',
    'box',
    'Inventory and label scans',
    'Enter a product or photograph its label on Android. Check suggested fields before saving, review low stock and prepare a restock list.',
    'Plan a restock',
    '/solutions/grocery',
  ],
  [
    'orders',
    'bag',
    'Pickup orders',
    'Follow each basket from placed to ready to collected. Android can announce incoming orders and notify the customer when a bag is packed.',
    'Try a pickup',
    '#preview',
  ],
  [
    'whatsapp',
    'chat',
    'WhatsApp requests',
    'Customers send a prepared message. Check available quantities, suggest changes and reserve the items after the customer confirms.',
    'See a stock check',
    '/solutions/kirana',
  ],
  [
    'payments',
    'wallet',
    'Payments and sales',
    'Record cash, card or UPI at collection. Online UPI requires a configured vendor. Check the payment status before taking money.',
    'Read the payment guide',
    '/resources/guides',
  ],
  [
    'customers',
    'people',
    'Customer records',
    'Review customer details for the selected shop. Customers can use their Android order history to buy again at current prices.',
    'Explore the dashboard',
    '/demo',
  ],
  [
    'sales',
    'chart',
    'Sales reports',
    'Compare sales across dates and view completed transactions by product. See which shops still have bags to prepare.',
    'Explore multiple locations',
    '/solutions/multi-location',
  ],
] as const;
export default function Features() {
  return (
    <Site theme="features">
      <section className="tool-hero">
        <div className="market-wrap">
          <div>
            <h1>
              From shelf <em>to sale.</em>
            </h1>
            <div className="market-actions">
              <Action href="/store/_preview">Try a storefront</Action>
              <Action light href="/demo">
                Open dashboard
              </Action>
            </div>
          </div>
          <FeatureStudio />
        </div>
      </section>
      <section className="market-wrap features-list">
        {tools.map(([id, icon, title, text, link, href]) => (
          <article id={id} key={id}>
            <span className="tile-icon">
              <Icon name={icon} size={26} />
            </span>
            <h3>{title}</h3>
            <p>{text}</p>
            <Link href={href} className="ink-link">
              {link}
              <Icon name="rise" size={16} />
            </Link>
          </article>
        ))}
      </section>
      <PickupPreview />
      <NextStep />
    </Site>
  );
}

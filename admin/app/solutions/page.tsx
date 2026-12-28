import Link from 'next/link';
import { Intro, NextStep, Site } from '../market';
import { Icon } from '../icons';
import { Facade } from './facade';
import { shops } from './shops';
export const metadata = { title: 'Solutions for local shops · Vyapaar' };
export default function Solutions() {
  return (
    <Site theme="directory">
      <section className="market-wrap page-block">
        <Intro title="What kind of shop" accent="do you run?" />
        <div className="shop-gallery">
          {shops.map((shop) => (
            <Link key={shop.slug} data-shop={shop.slug} href={'/solutions/' + shop.slug}>
              <Facade shop={shop.slug} />
              <div>
                <small>{shop.tag}</small>
                <h2>{shop.name}</h2>
              </div>
              <p>{shop.intro}</p>
              <span className="tile-icon">
                <Icon name="rise" size={24} />
              </span>
            </Link>
          ))}
        </div>
      </section>
      <NextStep />
    </Site>
  );
}

import { notFound } from 'next/navigation';
import { Action, Site } from '../../market';
import { shops } from '../shops';
import Link from 'next/link';
import { Icon } from '../../icons';
type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return shops.map(({ slug }) => ({ slug }));
}
export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  return { title: (shops.find((shop) => shop.slug === slug)?.name ?? 'Solutions') + ' · Vyapaar' };
}
export default async function Solution({ params }: Props) {
  const { slug } = await params;
  const shop = shops.find((item) => item.slug === slug);
  if (!shop) notFound();
  return (
    <Site theme="business">
      <div className="shop-story" data-shop={slug}>
        <section className="shop-scene">
          <div className="market-wrap">
            <div className="shop-text">
              <Link href="/solutions" className="ink-link">
                ← All solutions
              </Link>
              <h1>{shop.name}</h1>
              <div className="market-actions">
                <Action href="/demo">Try the dashboard</Action>
                <Link href={'/features#' + shop.tool} className="ink-link">
                  {shop.tag}
                  <Icon name="rise" size={17} />
                </Link>
              </div>
            </div>
            <img
              src={'/market/' + shop.photo + '.webp'}
              alt={shop.alt}
              width={1536}
              height={1024}
              fetchPriority="high"
            />
          </div>
        </section>
        <section className="market-wrap shop-guide">
          <div>
            <h2>{shop.example}</h2>
          </div>
          <ol>
            {shop.steps.map(([title, body], i) => (
              <li key={title}>
                <b>0{i + 1}</b>
                <div>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <div className="market-wrap shop-next">
          <Action href="/register">Create your store</Action>
          <Link href="/solutions" className="ink-link">
            Other shops <Icon name="arrow" />
          </Link>
        </div>
      </div>
    </Site>
  );
}

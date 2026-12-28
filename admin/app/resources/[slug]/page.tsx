import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Site, Action } from '../../market';
import { guides } from '../guides';
import { Icon } from '../../icons';
import Video from '../video';
type Props = { params: Promise<{ slug: string }> };
export function generateStaticParams() {
  return guides.map(({ slug }) => ({ slug }));
}
export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  return { title: (guides.find((g) => g.slug === slug)?.title ?? 'Resources') + ' · Vyapaar' };
}
export default async function Resource({ params }: Props) {
  const { slug } = await params;
  const guide = guides.find((g) => g.slug === slug);
  if (!guide) notFound();
  return (
    <Site theme="guide">
      <article className="market-wrap page-block article" data-guide={slug}>
        <Link className="ink-link" href="/resources">
          ← Resources
        </Link>
        <header className="guide-title">
          <h1>{guide.title}</h1>
          <span aria-hidden="true">
            <Icon name={guide.icon} size={74} />
          </span>
        </header>
        {slug === 'videos' ? (
          <Video />
        ) : (
          <div className="reading">
            <nav aria-label="On this page">
              <span className="eyebrow">In this guide</span>
              {guide.sections.map(([name], i) => (
                <a href={'#part-' + i} key={name}>
                  {name}
                </a>
              ))}
            </nav>
            <div>
              {guide.sections.map(([name, content], i) => (
                <section id={'part-' + i} key={name}>
                  <h2>{name}</h2>
                  <p>{content}</p>
                </section>
              ))}
            </div>
          </div>
        )}
        <div className="market-actions">
          <Action href="/demo">Explore the demo</Action>
          <Action light href="/support">
            Get help
          </Action>
        </div>
      </article>
    </Site>
  );
}

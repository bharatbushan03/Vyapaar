import { notFound } from 'next/navigation';
import { Site, Action } from '../../market';
export function generateStaticParams() {
  return [{ slug: 'privacy' }, { slug: 'terms' }];
}
export default async function LegalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!['privacy', 'terms'].includes(slug)) notFound();
  const privacy = slug === 'privacy';
  const sections = privacy
    ? [
        [
          'Shop details',
          'The published storefront can display shop information and product availability. Check your business contact details and pickup location before publishing.',
        ],
        [
          'Sign-in and devices',
          'Remember device stores your workspace session in this browser. Sign out after using a shared computer.',
        ],
        [
          'Support and messages',
          'A support request includes your name, email and message. Avoid including passwords, payment information or private basket links. Check the recipient before sending a WhatsApp message.',
        ],
      ]
    : [
        [
          'Using the demo',
          'Explore the dashboard with sample records. Changes reset when the page reloads. Use fictional details in the demo.',
        ],
        [
          'Managing a shop',
          'Use an account assigned to your shop. Review product names, stock, prices and pickup details before publishing.',
        ],
        [
          'Orders and prices',
          'A WhatsApp request needs customer confirmation before stock is held. Check the final quantity and payment status before handing over goods. The plans shown on the pricing page are provisional.',
        ],
      ];
  return (
    <Site theme={slug}>
      <article className="market-wrap page-block article">
        <h1>{privacy ? 'Privacy policy' : 'Terms of use'}</h1>
        {sections.map(([title, body]) => (
          <section className="policy" key={title}>
            <h2>{title}</h2>
            <p>{body}</p>
          </section>
        ))}
        <aside className="draft-note">
          This draft is awaiting legal review. Please use sample data during evaluation.
        </aside>
        <Action href="/support">Contact support</Action>
      </article>
    </Site>
  );
}

import Store from '../store';

export { metadata } from '../page';

// A real shop slug cannot contain "_". Static hosts resolve new shops via /store?slug=…
export function generateStaticParams() {
  return [{ slug: '_preview' }];
}
export default function Storefront() {
  return <Store />;
}

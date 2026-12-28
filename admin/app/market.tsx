import type { ReactNode } from 'react';
import Link from 'next/link';
import { PublicNav, PublicFooter } from './public-nav';
import { Icon } from './icons';

export function Site({ children, theme }: { children: ReactNode; theme?: string }) {
  return (
    <>
      <PublicNav />
      <main className="market" id="main" data-theme={theme}>
        {children}
      </main>
      <PublicFooter />
    </>
  );
}

export function Action({
  href,
  children,
  light = false,
}: {
  href: string;
  children: ReactNode;
  light?: boolean;
}) {
  return (
    <Link className={'market-btn' + (light ? ' secondary' : '')} href={href}>
      {children}
      <Icon name="arrow" />
    </Link>
  );
}

export function Intro({
  title,
  accent,
  children,
}: {
  title: string;
  accent: string;
  children?: ReactNode;
}) {
  return (
    <div className="intro">
      <h1>
        {title} <em>{accent}</em>
      </h1>
      {children}
    </div>
  );
}

export function NextStep() {
  return (
    <section className="market-wrap invitation">
      <h2>
        Ready to open <em>your shop?</em>
      </h2>
      <div className="market-actions">
        <Action href="/register">Create your store</Action>
        <Action href="/demo" light>
          Try the demo
        </Action>
      </div>
    </section>
  );
}

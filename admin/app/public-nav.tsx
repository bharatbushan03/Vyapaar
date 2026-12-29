'use client';
import BrandMark from './brand-mark';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Icon, type SymbolName } from './icons';

type Group = { label: string; href: string; overview: string; entries: [string, string, SymbolName][] };
const menus: Group[] = [
  {
    label: 'Features',
    href: '/features',
    overview: 'All features',
    entries: [
      ['Online storefront', '/features#storefront', 'shop'],
      ['Inventory and label scans', '/features#inventory', 'box'],
      ['Pickup orders', '/features#orders', 'bag'],
      ['WhatsApp requests', '/features#whatsapp', 'chat'],
      ['Payments and sales', '/features#payments', 'wallet'],
      ['Customer records', '/features#customers', 'people'],
      ['Sales reports', '/features#sales', 'chart'],
      ['Interactive pickup', '/features#preview', 'play'],
      ['Sample shop', '/store/_preview', 'shop'],
      ['Dashboard demo', '/demo', 'chart'],
    ],
  },
  {
    label: 'Solutions',
    href: '/solutions',
    overview: 'All solutions',
    entries: [
      ['Kirana stores', '/solutions/kirana', 'shop'],
      ['Grocery stores', '/solutions/grocery', 'sprig'],
      ['Supermarkets', '/solutions/supermarket', 'bag'],
      ['Local retailers', '/solutions/local', 'box'],
      ['Multiple locations', '/solutions/multi-location', 'pin'],
    ],
  },
  {
    label: 'Pricing',
    href: '/pricing',
    overview: 'Compare all plans',
    entries: [
      ['Starter', '/pricing#starter', 'shop'],
      ['Growth', '/pricing#growth', 'chart'],
      ['Business', '/pricing#business', 'people'],
    ],
  },
  {
    label: 'Resources',
    href: '/resources',
    overview: 'All resources',
    entries: [
      ['Getting started', '/resources/getting-started', 'sprig'],
      ['Store documentation', '/resources/documentation', 'book'],
      ['Business guides', '/resources/guides', 'bag'],
      ['Video walkthrough', '/resources/videos', 'play'],
      ['Product updates', '/resources/updates', 'sun'],
      ['About Vyapaar', '/about', 'people'],
    ],
  },
  {
    label: 'Support',
    href: '/support',
    overview: 'Help centre',
    entries: [
      ['Sign-in help', '/support#access', 'people'],
      ['Publishing a shop', '/support#publishing', 'shop'],
      ['Stock counts', '/support#stock', 'box'],
      ['WhatsApp orders', '/support#whatsapp', 'chat'],
      ['Sales and payments', '/support#sales', 'wallet'],
      ['Contact support', '/support#contact', 'chat'],
      ['Find a shop', '/store', 'pin'],
      ['Privacy policy', '/legal/privacy', 'book'],
      ['Terms of use', '/legal/terms', 'book'],
    ],
  },
];

export function Brand() {
  return (
    <Link className="market-brand" href="/" aria-label="Vyapaar home">
      <BrandMark />
      vyapaar<b>.</b>
    </Link>
  );
}

export function PublicNav() {
  const path = usePathname();
  const [open, setOpen] = useState('');
  const [mobile, setMobile] = useState(false);
  const head = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const hovered = useRef('');
  function cancelClose() {
    window.clearTimeout(closeTimer.current);
  }
  function close() {
    cancelClose();
    hovered.current = '';
    setOpen('');
    setMobile(false);
  }
  useEffect(() => {
    close();
    function outside(e: Event) {
      if (!head.current?.contains(e.target as Node)) close();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && !head.current?.contains(e.target as Node)) close();
    }
    document.addEventListener('keydown', escape);
    const compact = matchMedia('(max-width: 1010px)');
    compact.addEventListener('change', close);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      cancelClose();
      document.removeEventListener('keydown', escape);
      compact.removeEventListener('change', close);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [path]);
  return (
    <header
      className="public-head"
      ref={head}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        if (open) {
          cancelClose();
          hovered.current = '';
          document.getElementById('menu-' + open)?.focus();
          setOpen('');
        } else if (mobile) {
          toggle.current?.focus();
          close();
        }
      }}
      onClick={(e) => {
        if ((e.target as Element).closest('a')) close();
      }}
    >
      <div className="market-wrap head-inner">
        <Brand />
        <nav className={'market-nav' + (mobile ? ' expanded' : '')} id="main-menu" aria-label="Primary">
          {menus.map(({ label, href, overview, entries }) => (
            <div
              key={label}
              className="market-nav-item"
              data-section={label}
              onPointerEnter={(e) => {
                if (mobile || e.pointerType !== 'mouse') return;
                cancelClose();
                hovered.current = label;
                setOpen(label);
              }}
              onPointerLeave={(e) => {
                if (mobile || e.pointerType !== 'mouse') return;
                const item = e.currentTarget;
                hovered.current = '';
                cancelClose();
                // Allow a diagonal movement from the label into the dropdown.
                closeTimer.current = window.setTimeout(() => {
                  if (!item.querySelector('.market-menu :focus-visible'))
                    setOpen((current) => (current === label ? '' : current));
                }, 170);
              }}
              onBlur={(e) => {
                if (!mobile && !e.currentTarget.contains(e.relatedTarget as Node) && hovered.current !== label)
                  setOpen((current) => (current === label ? '' : current));
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' && !(e.target as Element).closest('.market-menu')) {
                  e.preventDefault();
                  cancelClose();
                  setOpen(label);
                  requestAnimationFrame(() =>
                    document.querySelector<HTMLAnchorElement>('#links-' + label + ' a')?.focus()
                  );
                }
              }}
            >
              <Link
                href={href}
                aria-current={path === href ? 'page' : path.startsWith(href + '/') ? 'location' : undefined}
              >
                {label}
              </Link>
              <button
                type="button"
                id={'menu-' + label}
                aria-label={label + ' menu'}
                aria-controls={'links-' + label}
                aria-expanded={open === label}
                onClick={(e) => {
                  cancelClose();
                  if (e.detail > 0 && hovered.current === label) {
                    hovered.current = '';
                    setOpen(label);
                  } else setOpen(open === label ? '' : label);
                }}
              >
                <Icon name="down" size={15} />
              </button>
              <div className="market-menu" id={'links-' + label} hidden={open !== label}>
                {open === label && (
                  <>
                    <Link href={href}>
                      {overview}
                      <Icon name="rise" size={16} />
                    </Link>
                    {entries.map(([text, url, icon]) => (
                      <a key={url} href={url}>
                        <Icon name={icon} size={18} />
                        {text}
                      </a>
                    ))}
                  </>
                )}
              </div>
            </div>
          ))}
          <Link className="menu-extra" href="/about">
            About us
          </Link>
          <Link className="menu-extra" href="/demo">
            Explore demo
          </Link>
          <Link className="menu-extra" href="/register">
            Create your store
          </Link>
        </nav>
        <div className="head-actions">
          <Link href={path === '/login' ? '/demo' : '/login'}>
            {path === '/login' ? 'Try demo' : 'Sign in'}
          </Link>
          <Link className="market-btn" href="/register">
            Create your store <Icon name="rise" size={17} />
          </Link>
          <button
            ref={toggle}
            type="button"
            className="mobile-toggle"
            aria-controls="main-menu"
            aria-expanded={mobile}
            aria-label="Toggle navigation"
            onClick={() => {
              setMobile(!mobile);
              setOpen('');
            }}
          >
            <Icon name={mobile ? 'close' : 'menu'} size={24} />
          </button>
        </div>
      </div>
    </header>
  );
}

const groups = [
  [
    'Product',
    ['Features', '/features'],
    ['Solutions', '/solutions'],
    ['Pricing', '/pricing'],
    ['Interactive demo', '/demo'],
    ['Sample shop', '/store/_preview'],
  ],
  [
    'Learn',
    ['Resources', '/resources'],
    ['Getting started', '/resources/getting-started'],
    ['Video walkthrough', '/resources/videos'],
    ['Updates', '/resources/updates'],
  ],
  ['Vyapaar', ['About', '/about'], ['Support', '/support'], ['Sign in', '/login'], ['Find a shop', '/store']],
] as const;
export function PublicFooter() {
  return (
    <footer className="public-foot">
      <div className="market-wrap">
        <div className="foot-columns">
          <div>
            <Brand />
          </div>
          {groups.map(([title, ...links]) => (
            <div key={title}>
              <strong>{title}</strong>
              {links.map(([label, url]) => (
                <Link href={url} key={label}>
                  {label}
                </Link>
              ))}
            </div>
          ))}
        </div>
        <div className="foot-line">
          <span>© 2026 Vyapaar</span>
          <Link href="/photo-credits">Photo credits</Link>
          <Link href="/legal/privacy">Privacy</Link>
          <Link href="/legal/terms">Terms</Link>
        </div>
      </div>
    </footer>
  );
}

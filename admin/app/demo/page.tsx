import type { Metadata } from 'next';
import Link from 'next/link';
import { Brand } from '../public-nav';
import { Icon } from '../icons';
import DemoDashboard from './dashboard';

export const metadata: Metadata = { title: 'Interactive shop demo · Vyapaar' };
export default function DemoPage() {
  return (
    <div className="demo-site">
      <header className="demo-head">
        <div className="market-wrap head-inner">
          <Brand />
          <span className="demo-label">
            Demo mode <span>· Sample data resets on refresh</span>
          </span>
          <div className="head-actions">
            <Link href="/">Back to site</Link>
            <Link href="/register" className="market-btn">
              Create your store <Icon name="rise" size={16} />
            </Link>
          </div>
        </div>
      </header>
      <DemoDashboard />
    </div>
  );
}

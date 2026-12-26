import './globals.css';
import './dashboard.css';
import './platform.css';
import './whatsapp.css';
import type { Metadata } from 'next';
export const metadata: Metadata = {title:'Vyapaar — Management console',description:'Manage shops, inventory, customers, orders and transactions.'};
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html>; }

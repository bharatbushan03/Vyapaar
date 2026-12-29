import './globals.css';
import './dashboard.css';
import './platform.css';
import './whatsapp.css';
import './public.css';
import './sections.css';
import './product-photos.css';
import type { Metadata } from 'next';
export const metadata: Metadata = {title:'Vyapaar — Neighbourhood retail',description:'Create a shop catalogue, manage inventory and take orders for local pickup with Vyapaar.'};
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html>; }

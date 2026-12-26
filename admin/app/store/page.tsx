import type {Metadata} from 'next';
import Store from './store';

export const metadata:Metadata={title:'Vyapaar · Order for pickup',referrer:'no-referrer',robots:{index:false,follow:false}};
export default function StorePage(){return <Store/>;}

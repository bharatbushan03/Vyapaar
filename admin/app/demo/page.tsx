import type { Metadata } from 'next';
import Masthead from '../masthead';
import DemoDashboard from './dashboard';

export const metadata: Metadata = { title: 'Vyapaar — Admin demo' };

export default function DemoPage() {
  return <>
    <Masthead demo />
    <DemoDashboard />
  </>;
}

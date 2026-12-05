import type { Metadata } from 'next';
import VariationsClient from '@/components/VariationsClient';

export const metadata: Metadata = {
  title: 'Variations — Pattabiram Sweets',
  description: 'Manage product variation types such as Size, Flavor, or Weight.',
};

export default function VariationsPage() {
  return <VariationsClient />;
}

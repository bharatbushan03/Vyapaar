import type { Shop } from './api';

export type Point = { latitude: number; longitude: number };
type Location = Point & { address: string };

export function shopLocation(shop: Shop): Location | undefined {
  const { latitude, longitude } = shop;
  if (typeof latitude === 'number' && Math.abs(latitude) <= 85 &&
      typeof longitude === 'number' && Math.abs(longitude) <= 180) {
    return { latitude, longitude, address: shop.address || shop.city };
  }
}

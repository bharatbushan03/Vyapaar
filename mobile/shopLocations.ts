import type { Shop } from './api';

export type Point = { latitude: number; longitude: number };
type Location = Point & { address: string; sample?: boolean };

// Replace these presentation pins with the verified pickup addresses when available.
const jammuPins: Record<number, Location> = {
  2: { latitude: 32.7295, longitude: 74.8583, address: 'Jammu', sample: true },
  3: { latitude: 32.7042, longitude: 74.8796, address: 'Jammu', sample: true },
};

export function shopLocation(shop: Shop): Location | undefined {
  const { latitude, longitude } = shop;
  if (typeof latitude === 'number' && Math.abs(latitude) <= 85 &&
      typeof longitude === 'number' && Math.abs(longitude) <= 180) {
    return { latitude, longitude, address: shop.address || shop.city };
  }
  if (shop.city.trim().toLowerCase() === 'jammu') return jammuPins[shop.id];
}

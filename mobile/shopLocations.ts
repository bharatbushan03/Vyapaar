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

export function shopDistance(point: Point, shop: Shop) {
  const location = shopLocation(shop);
  if (!location) return Infinity;
  const radians = Math.PI / 180;
  const a = Math.sin((location.latitude - point.latitude) * radians / 2) ** 2 +
    Math.cos(point.latitude * radians) * Math.cos(location.latitude * radians) *
    Math.sin((location.longitude - point.longitude) * radians / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function nearestShops(shops: Shop[], point: Point) {
  return [...shops].sort((a, b) => shopDistance(point, a) - shopDistance(point, b) || a.name.localeCompare(b.name))
    .slice(0, 5);
}

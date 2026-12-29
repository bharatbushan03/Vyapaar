import type { CatalogProduct } from './api';

export {matches, matchList} from './productSearch';

const highlights = ['Kashmiri Apples', 'Vine Tomatoes', 'Whole Milk', 'Whole Wheat Bread', 'Robusta Bananas',
  'Carrots', 'Farm Eggs', 'Baby Spinach', 'Basmati Rice', 'Red Grapes', 'Nagpur Oranges', 'Butter Cookies'];

export function shopOrder(a: CatalogProduct, b: CatalogProduct) {
  if (a.available !== b.available) return a.available ? -1 : 1;
  const rank = (name: string) => {
    const index = highlights.indexOf(name);
    return index < 0 ? highlights.length : index;
  };
  return rank(a.name) - rank(b.name);
}

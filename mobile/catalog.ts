import type { CatalogProduct } from './api';

const pictures: [RegExp, number][] = [
  [/apple juice|mango drink|badam drink/i, require('./assets/groceries/beverage_box.png')],
  [/banana chips|aloo bhujia|corn chips|makhana/i, require('./assets/groceries/shopping_bags.png')],
  [/tomato/i, require('./assets/groceries/tomato.png')],
  [/\bapple/i, require('./assets/groceries/red_apple.png')],
  [/bread|buns|rusk|khari/i, require('./assets/groceries/bread.png')],
  [/carrot/i, require('./assets/groceries/carrot.png')],
  [/orange|mosambi/i, require('./assets/groceries/tangerine.png')],
  [/potato/i, require('./assets/groceries/potato.png')],
  [/onion/i, require('./assets/groceries/onion.png')],
  [/cucumber/i, require('./assets/groceries/cucumber.png')],
  [/corn/i, require('./assets/groceries/ear_of_corn.png')],
  [/mushroom/i, require('./assets/groceries/mushroom.png')],
  [/chilli/i, require('./assets/groceries/hot_pepper.png')],
  [/capsicum/i, require('./assets/groceries/bell_pepper.png')],
  [/banana/i, require('./assets/groceries/banana.png')],
  [/grapes/i, require('./assets/groceries/grapes.png')],
  [/pear/i, require('./assets/groceries/pear.png')],
  [/pineapple/i, require('./assets/groceries/pineapple.png')],
  [/watermelon/i, require('./assets/groceries/watermelon.png')],
  [/kiwi/i, require('./assets/groceries/kiwi_fruit.png')],
  [/strawberr/i, require('./assets/groceries/strawberry.png')],
  [/beans|dal\b|rajma|chana/i, require('./assets/groceries/beans.png')],
  [/rice/i, require('./assets/groceries/cooked_rice.png')],
  [/egg/i, require('./assets/groceries/egg.png')],
  [/salted butter|ghee/i, require('./assets/groceries/butter.png')],
  [/cheese|cheddar|paneer|mozzarella/i, require('./assets/groceries/cheese_wedge.png')],
  [/peanut/i, require('./assets/groceries/peanuts.png')],
  [/coconut/i, require('./assets/groceries/coconut.png')],
  [/iced tea|lemonade/i, require('./assets/groceries/lemon.png')],
  [/tea|chai/i, require('./assets/groceries/teapot.png')],
  [/coffee/i, require('./assets/groceries/hot_beverage.png')],
  [/broccoli/i, require('./assets/groceries/broccoli.png')],
  [/garlic/i, require('./assets/groceries/garlic.png')],
  [/avocado/i, require('./assets/groceries/avocado.png')],
];
const categories: Record<string, number> = {
  'Bakery & Snacks': require('./assets/groceries/cookie.png'),
  'Dairy & Eggs': require('./assets/groceries/glass_of_milk.png'),
  Drinks: require('./assets/groceries/cup_with_straw.png'),
  Fruit: require('./assets/groceries/basket.png'),
  Produce: require('./assets/groceries/leafy_green.png'),
  Spices: require('./assets/groceries/salt.png'),
  Household: require('./assets/groceries/soap.png'),
  Pantry: require('./assets/groceries/sheaf_of_rice.png'),
};
export function productPicture(product: Pick<CatalogProduct, 'name' | 'category' | 'image_url'>) {
  if (product.image_url?.startsWith('https://')) return {uri: product.image_url};
  return pictures.find(([pattern]) => pattern.test(product.name))?.[1] ??
    categories[product.category] ?? require('./assets/groceries/shopping_bags.png');
}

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

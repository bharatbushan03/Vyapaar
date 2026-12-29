import type { Customer, Draft, Order, Product, Sale, Shop } from '../../lib/api';

const shopProfiles = [
  { name: 'Green Basket Mart', city: 'Pune', is_public: true, owner: 'Neha Kulkarni' },
  { name: 'Lakeview Kirana', city: 'Bengaluru', is_public: true, owner: 'Arjun Rao' },
  { name: 'Spice Lane Grocers', city: 'Jaipur', is_public: true, owner: 'Meera Sharma' },
  { name: 'Harbour Daily Needs', city: 'Mumbai', is_public: false, owner: 'Dev Shah' },
];

const catalog = [
  ['Alphonso mangoes', 'Orchard Lane', 'Fruit', '1 kg', 480],
  ['Basmati rice', 'Golden Harvest', 'Pantry', '5 kg', 720],
  ['Toor dal', 'Daily Pantry', 'Pantry', '1 kg', 189],
  ['Coconut oil', 'Coastal Mill', 'Pantry', '1 L', 395],
  ['Whole wheat atta', 'Golden Harvest', 'Pantry', '5 kg', 268],
  ['Filter coffee', 'Bean Street', 'Drinks', '500 g', 339],
  ['Farm eggs', 'Meadow Farm', 'Dairy & Eggs', '12 pack', 115],
  ['Cow ghee', 'Meadow Farm', 'Dairy & Eggs', '500 mL', 425],
  ['Kashmiri chilli powder', 'Spice Lane', 'Spices', '200 g', 142],
  ['Mustard oil', 'Daily Pantry', 'Pantry', '1 L', 179],
  ['Sona masoori rice', 'Golden Harvest', 'Pantry', '5 kg', 398],
  ['Green cardamom', 'Spice Lane', 'Spices', '50 g', 215],
  ['Dishwashing liquid', 'Home Day', 'Household', '750 mL', 165],
  ['Rolled oats', 'Morning Table', 'Pantry', '1 kg', 299],
  ['Assam tea', 'Bean Street', 'Drinks', '500 g', 278],
  ['Peanut butter', 'Morning Table', 'Pantry', '510 g', 249],
  ['Baby spinach', 'Orchard Lane', 'Produce', '250 g', 62],
  ['Jeera biscuits', 'Baker Street', 'Bakery & Snacks', '200 g', 55],
] as const;

const examplePhotos:Record<string,string> = {
  'Basmati rice':'cooked_rice', 'Toor dal':'dal', 'Whole wheat atta':'atta', 'Farm eggs':'eggs',
  'Cow ghee':'ghee','Rolled oats':'oats','Assam tea':'tea','Baby spinach':'spinach',
};

const firstNames = ['Aditi', 'Kabir', 'Riya', 'Ishaan', 'Ananya', 'Rohan', 'Diya', 'Vikram', 'Sana', 'Nikhil'];
const lastNames = ['Patel', 'Menon', 'Joshi', 'Reddy', 'Kapoor', 'Nair', 'Saxena', 'Iyer'];
const paymentMethods = ['upi', 'cash', 'card', 'upi'];
const orderStatuses = ['placed', 'ready', 'completed', 'completed', 'cancelled', 'completed'] as const;
const dayMs = 86_400_000;

export type Member = { id: number; full_name: string; email: string };
export type DemoShop = {
  shop: Shop; products: Product[]; customers: Customer[]; sales: Sale[];
  orders: Order[]; drafts: Draft[]; members: Member[];
};

export function dateFor(day: number) {
  return new Date(day * dayMs).toISOString().slice(0, 10);
}

export function seedShops(today: number): DemoShop[] {
  return shopProfiles.map(({ owner, ...profile }, shopIndex) => {
    const id = shopIndex + 1;
    const products: Product[] = Array.from({ length: 10 + shopIndex }, (_, index) => {
      const [name, brand, category, unit, price] = catalog[(shopIndex * 4 + index) % catalog.length];
      return {
        id: id * 100 + index + 1, name, brand, category, unit, price,
        image_url: examplePhotos[name] ? '/examples/'+examplePhotos[name]+'.webp' : null,
        quantity: index < 2 ? index * 4 : 12 + ((index * 13 + id) % 82),
        expiry_date: index % 3 === 0 ? dateFor(today + 4 + index * 4) : null,
        verified: true,
      };
    });
    const customers: Customer[] = Array.from({ length: 28 + shopIndex * 3 }, (_, index) => {
      const first = firstNames[(index + shopIndex * 2) % firstNames.length];
      const last = lastNames[(Math.floor(index / firstNames.length) + shopIndex) % lastNames.length];
      return {
        id: id * 100 + index + 1, full_name: `${first} ${last}`,
        email: `${first.toLowerCase()}.${last.toLowerCase()}@${id}.example.com`,
        phone: index % 4 === 0 ? null : `+91 00000 ${String(id * 100 + index + 1).padStart(5, '0')}`,
      };
    });
    const sales: Sale[] = Array.from({ length: 180 }, (_, offset) => {
      const date = dateFor(today - offset);
      const weekday = new Date(date).getUTCDay();
      const weekend = weekday === 0 || weekday === 6;
      const count = 3 + ((offset * offset + shopIndex * 7 + offset * shopIndex) % 11) + (weekend ? 4 : 0);
      return Array.from({ length: count }, (_, index) => {
        const product = products[(offset + index + shopIndex) % products.length];
        const customer = customers[(offset * 3 + index * 7) % customers.length];
        const quantity = 1 + ((offset * 3 + index * 7 + shopIndex) % 4);
        const saleId = (179 - offset) * 100 + (19 - index) * 4 + id;
        return {
          id: saleId, transaction_ref: `DEMO-${String(saleId).padStart(5, '0')}`,
          customer_name: customer.full_name, product_name: product.name, quantity,
          total_amount: quantity * (product.price ?? 0),
          payment_method: paymentMethods[(offset + index + shopIndex) % paymentMethods.length],
          status: 'completed',
          purchased_at: `${date}T${String(12 - Math.floor(index / 4)).padStart(2, '0')}:${String(55 - (index % 4) * 15 - shopIndex).padStart(2, '0')}:00Z`,
        };
      });
    }).flat();
    const orders: Order[] = Array.from({ length: 10 + shopIndex }, (_, index) => {
      const items = products.slice(index % 4, index % 4 + 2).map((product, itemIndex) => ({
        product_id: product.id, image_url:product.image_url, name: product.name, quantity: 1 + ((index + itemIndex) % 3),
        unit_price: product.price ?? 0,
      }));
      const orderId = `demo-${id}-${index + 1}`;
      return {
        id: orderId, code: orderId.toUpperCase(), customer_name: customers[index].full_name,
        source: index === 1 ? 'whatsapp' : 'app', status: orderStatuses[index % orderStatuses.length],
        created_at: `${dateFor(today - Math.floor(index / 2))}T06:00:00Z`,
        pickup_at: `${dateFor(today - Math.floor(index / 2))}T12:00:00Z`,
        items, total: items.reduce((total, item) => total + item.quantity * item.unit_price, 0),
      };
    });
    const drafts: Draft[] = [
      { id: id * 100 + 1, status: 'pending_review', draft: {
        name: 'Roasted makhana', brand: 'Morning Table', category: 'Bakery & Snacks', unit: '100 g',
        price: 119, quantity: 18, review_notes: ['Confirm the pack size and shelf price.'],
      } },
      { id: id * 100 + 2, status: 'verified', draft: { ...products[0] } },
    ];
    return {
      shop: { id, ...profile }, products, customers, sales, orders, drafts,
      members: [{ id, full_name: owner, email: `shopkeeper-${id}@example.com` }],
    };
  });
}

export function seedApplications() {
  return [{
    id: 1, full_name: 'Kavya Verma', email: 'kavya.verma@example.com',
    shop_name: 'Garden Gate Foods', shop_type: 'Grocery',
    address: '12 Sample Market Road', city: 'Ahmedabad', phone: '+91 00000 00001',
  }];
}

import type { SymbolName } from '../icons';
export const guides: {
  slug: string;
  title: string;
  label: string;
  summary: string;
  icon: SymbolName;
  sections: string[][];
}[] = [
  {
    slug: 'getting-started',
    title: 'Open your first shop',
    label: 'Getting started',
    icon: 'shop',
    summary: 'Create a workspace and check what customers see before sharing your link.',
    sections: [
      [
        'Create your workspace',
        'Use Create your store with a shopkeeper email. Check the business details and storefront address. Your new shop starts hidden so you can prepare it.',
      ],
      [
        'Add a first product',
        'Choose your shop and open Inventory. Add a name, selling price, available quantity and unit. For example, enter Bread, ₹40, 5 and pieces.',
      ],
      [
        'Check the pickup point',
        'In the Android shopkeeper view, pin the entrance customers should use. Check the city, address and directions before sharing the shop.',
      ],
      [
        'Publish and check',
        'In Shop settings, turn on Publish to the mobile catalog and save. Open Find a shop, choose your business and check that the price and availability match the shelf.',
      ],
    ],
  },
  {
    slug: 'documentation',
    title: 'Know your workspace',
    label: 'Store documentation',
    icon: 'book',
    summary: 'Find the right screen for products, orders, payments and staff access.',
    sections: [
      [
        'Shop settings',
        'Choose the shop in the switcher before making a change. Set visibility and shop details here. Platform administrators can grant or revoke shop access.',
      ],
      [
        'Inventory and AI drafts',
        'Add, edit and archive products in Inventory. Review label suggestions in AI drafts and verify each field against the physical item before saving.',
      ],
      [
        'Pickup orders and WhatsApp requests',
        'Pickup orders tracks confirmed baskets. WhatsApp requests holds proposals that may still need a response. A request alone does not reserve stock.',
      ],
      [
        'Transactions and customers',
        'A completed sale has a line for each product. Match lines by transaction reference and check the payment method. Customer records belong to the selected shop.',
      ],
    ],
  },
  {
    slug: 'guides',
    title: 'Run the daily pickup queue',
    label: 'Business guides',
    icon: 'bag',
    summary: 'A counter routine for stock checks, handovers and payments.',
    sections: [
      [
        'Before opening',
        'Look for low stock, products close to expiry and missing prices. Check the physical counts. In the Android restock list, review suggested quantities before sharing.',
      ],
      [
        'When a message arrives',
        'Check the basket against the shelf. If you can only supply some items, offer the available quantities. Wait for the customer to approve the new total.',
      ],
      [
        'At handover',
        'Match the pickup code and check the payment status. For pay on collection, record the method used. For online payments, verify the status before completing the order.',
      ],
      [
        'Before closing',
        'Review any remaining placed or ready orders. Compare completed transactions with the day’s payments and update any stock counts that need correction.',
      ],
    ],
  },
  {
    slug: 'videos',
    title: 'See a shop in action',
    label: 'Video walkthrough',
    icon: 'play',
    summary: 'Follow a three-minute sample order from a shopping list to a completed cash sale.',
    sections: [],
  },
  {
    slug: 'updates',
    title: 'Inside Vyapaar',
    label: 'Product updates',
    icon: 'sprig',
    summary: 'Explore the storefront, pickup and shop management tools available today.',
    sections: [
      [
        'A shareable shop',
        'Owners can choose a storefront address during registration. Once published, their shop appears in the directory with products and availability.',
      ],
      [
        'WhatsApp basket review',
        'At participating shops, customers can choose a time and send a prepared request. Sellers can accept or revise quantities before the customer confirms.',
      ],
      [
        'Shopping in familiar words',
        'The Android assistant accepts typed requests and supports speech in ten languages when configured. Shoppers can review matches before adding items.',
      ],
      [
        'Stock and pickup tools',
        'Shopkeepers can review a batch of stock changes, check expiry warnings and use spoken pickup announcements on supported phones.',
      ],
    ],
  },
];

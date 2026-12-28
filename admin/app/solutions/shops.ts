export const shops = [
  {
    slug: 'kirana',
    name: 'Kirana stores',
    photo: 'kirana',
    tool: 'whatsapp',
    alt: 'A kirana owner weighing lentils in her shop',
    tag: 'WhatsApp requests',
    intro: 'Turn a regular customer’s message into a basket you can check before they leave home.',
    example: 'Asha wants two loaves. You have one left.',
    steps: [
      [
        'Share the shelf',
        'Publish bread, milk and other staples with a clear pack size. Share the shop link with your regulars.',
      ],
      [
        'Check the request',
        'Open WhatsApp requests and offer one loaf. The customer sees the revised price before confirming.',
      ],
      [
        'Set the bag aside',
        'Once Asha confirms, pack the reserved items. Match her pickup code and record the payment.',
      ],
    ],
  },
  {
    slug: 'grocery',
    name: 'Grocery stores',
    photo: 'grocery',
    tool: 'inventory',
    alt: 'Freshly harvested carrots arranged on a market stall',
    tag: 'Fresh produce',
    intro: 'Sell loose produce by weight, keep pack sizes clear and plan the next morning’s restock.',
    example: 'There are five kilos of potatoes left at closing.',
    steps: [
      [
        'Set selling units',
        'Use kg for loose potatoes and pieces for packed bread. Customers can adjust supported loose units in quarter steps.',
      ],
      [
        'Count the shelf',
        'Check physical quantities against Inventory. Correct prices and stock after reviewing the changes.',
      ],
      [
        'Plan the next delivery',
        'Open the Android restock list. Compare seven days of sales against remaining units and review the list before sharing it.',
      ],
    ],
  },
  {
    slug: 'supermarket',
    name: 'Supermarkets',
    photo: 'supermarket',
    tool: 'orders',
    alt: 'A supermarket employee checking a product in an aisle',
    tag: 'Pickup queue',
    intro: 'Help the team separate new orders from bags that are packed and waiting at the counter.',
    example: 'Three customers are collecting groceries after work.',
    steps: [
      [
        'Sort the queue',
        'Open Pickup orders and filter by status. Start with the orders waiting for preparation.',
      ],
      [
        'Pack by order',
        'Use the item list and spoken pickup alerts on Android. Mark a bag ready only after checking the quantities.',
      ],
      [
        'Close each pickup',
        'Check the order code and payment status. Record any payment due before completing the order.',
      ],
    ],
  },
  {
    slug: 'local',
    name: 'Local retailers',
    photo: 'local',
    tool: 'storefront',
    alt: 'A homeware retailer arranging printed textiles beside handmade ceramics',
    tag: 'Product catalogue',
    intro: 'Make it easy for a neighbour to check a price or find the right pack before visiting.',
    example: 'A fresh batch of ceramic mugs arrives.',
    steps: [
      [
        'Capture the details',
        'List the mugs by colour and size. Choose pieces as the selling unit and count each design separately.',
      ],
      [
        'Check each listing',
        'Check the price on the shelf against the catalogue. Confirm that a single mug and a set have different names and prices.',
      ],
      [
        'Show what is available',
        'Check the public catalogue on a phone. Update the price or archive discontinued products in Inventory.',
      ],
    ],
  },
  {
    slug: 'multi-location',
    name: 'Multiple locations',
    photo: 'branches',
    tool: 'sales',
    alt: 'A row of independent shops in the evening',
    tag: 'Shop reports',
    intro: 'Let owners see the business across locations while staff focus on the shops assigned to them.',
    example: 'A second shop opens across town.',
    steps: [
      [
        'Create the branch',
        'An administrator creates the shop under Shops. Keep its catalogue hidden until the pickup details are ready.',
      ],
      [
        'Assign the right team',
        'Grant shop access in Shop settings. Staff use their own accounts and switch between assigned shops.',
      ],
      [
        'Compare operations',
        'Use Platform overview to check sales and open pickups across shops. Open a single branch to see its stock and customers.',
      ],
    ],
  },
];

const artwork = {
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  rise: 'M5 19 19 5M6 5h13v13',
  down: 'm6 9 6 6 6-6',
  bag: 'M5 7h14l1 14H4L5 7Zm4 2V6a3 3 0 0 1 6 0v3',
  shop: 'M4 12v9h16v-9M5 3h14l3 6a3.4 3.4 0 0 1-6.7 0 3.3 3.3 0 0 1-6.6 0A3.4 3.4 0 0 1 2 9l3-6Zm4 18v-6h6v6M9 9l1-6m5 6-1-6',
  box: 'm3 7 9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5v4',
  chart: 'M4 20V4m0 16h17M8 16v-4m5 4V5m5 11V9',
  chat: 'M21 11.5a9 9 0 0 1-13 8L3 21l1.4-5A9 9 0 1 1 21 11.5ZM8 10h8m-8 4h5',
  wallet: 'M20 8V5H5a2 2 0 0 0 0 4h16v11H5a2 2 0 0 1-2-2V7m18 6h-5v3h5',
  people: 'M15 21v-2a6 6 0 0 0-12 0v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm7-7a4 4 0 0 1 0 7m1 3a6 6 0 0 1 4 6',
  sprig: 'M4 21C5 14 11 9 17 7M6 16C5 6 15 5 21 3c-1 6-1 16-13 15M5 17C5 12 1 10 1 10',
  play: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0ZM10 8l6 4-6 4Z',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  check: 'm4 12 5 5L20 6',
  menu: 'M3 5h18M3 12h18M3 19h18',
  close: 'M5 5l14 14M19 5 5 19',
  book: 'M3 4q6-1 9 2 3-3 9-2v15q-6-1-9 2-3-3-9-2ZM12 6v15',
  eye: 'M2 12q10-16 20 0-10 16-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  hide: 'M3 3l18 18M8 5q8-3 14 7l-3 4M5 8l-3 4q6 10 14 7',
  pin: 'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0Zm-4 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  reset: 'M3 10a9 9 0 1 1 1 7m-1-7V4m0 6h6',
  sun: 'M12 1v4m0 14v4M1 12h4m14 0h4M4 4l3 3m10 10 3 3M4 20l3-3M17 7l3-3M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
};
export type SymbolName = keyof typeof artwork;
export function Icon({ name, size = 20 }: { name: SymbolName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={artwork[name]} />
    </svg>
  );
}

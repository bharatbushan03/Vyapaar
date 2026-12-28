const exporting = process.env.AMPLIFY_STATIC_EXPORT === '1';
/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  env: { NEXT_PUBLIC_STATIC_SHOPS: exporting ? '1' : '0' },
  ...(exporting ? { output: 'export' } : {}),
};
export default nextConfig;

// Build flags. The GitHub Pages build sets VITE_DEMO_ONLY=1 (docs/ARCHITECTURE.md:
// "GitHub Pages: sadece demo mode ve mock data"): no provider login exists there.
export const DEMO_ONLY = import.meta.env.VITE_DEMO_ONLY === '1';

// `vite build --mode gateway`: the app served by the user's own Cloudflare Worker
// (relay/, docs/KURULUM-IPHONE.md). Login is one access password; the provider
// account lives in the Worker's secrets and never reaches the phone.
export const GATEWAY = import.meta.env.MODE === 'gateway';
export const GATEWAY_BASE = '/x';

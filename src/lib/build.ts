// Build flags. The GitHub Pages build sets VITE_DEMO_ONLY=1 (docs/ARCHITECTURE.md:
// "GitHub Pages: sadece demo mode ve mock data"): no provider login exists there.
export const DEMO_ONLY = import.meta.env.VITE_DEMO_ONLY === '1';

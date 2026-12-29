# ezRunner
Multi-restaurant **home-delivery** platform (no dine-in / takeaway / tables): choose a delivery address → see restaurants that really deliver there → order through each restaurant's own backend → track the order.
Docs: `docs/DELIVERY_PLATFORM_PLAN.md`, `docs/EXISTING_SYSTEM_AUDIT.md`, `docs/MULTI_RESTAURANT_ARCHITECTURE.md`, `docs/CONNECTING_A_RESTAURANT.md`.

## Run
```
cp .env.example .env          # then edit (set ENABLE_MOCK_RESTAURANTS=true for demo restaurants)
npm run install:all
npm run dev:backend           # http://localhost:5100
npm run dev:frontend          # http://localhost:5200 (proxies /api)
npm test                      # backend tests (node:test)
npm --prefix backend run check   # probe every restaurant API and say what is wrong (e.g. wrong server on the port)
npm run build                 # frontend production build
```
Production: `NODE_ENV=production`, `CORS_ORIGINS`, https `RESTAURANT_*_API_URL`s, serve `frontend/dist`, set `VITE_EZRUNNER_API_URL` if the API is on another origin.

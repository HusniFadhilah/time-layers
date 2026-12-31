# Deployment

```bash
npm ci && npm run build
```

Upload `out/` to any static host. No server code, database or environment variable is needed. `vercel.json` adds one rewrite (`/api/oam/meta` to OpenAerialMap, which does not allow direct browser calls) and cache headers for the 3D files; on another host, recreate the rewrite or the aerial-photo layer stays empty.

- Serve from the domain root. Asset paths such as `/data/...` and `/vendor/...` are absolute, so a sub-path needs `basePath` changes in the code.
- `.mjs` files must be served as `text/javascript` (the map worker is `/vendor/maplibre-gl-worker.mjs`).
- Use HTTPS; browsers only allow geolocation on secure origins.

**Vercel:** `npx vercel` from the project folder, framework preset Next.js. **Netlify or Cloudflare Pages:** build command `npm run build`, publish directory `out`.

Saved views and community entries stay in each visitor's browser. Sharing them between people would need a backend with moderation, which this version does not include.

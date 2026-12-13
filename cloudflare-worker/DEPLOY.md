# Cloudflare Worker (WebSocket szoba-szerver) telepítése — 3 egyszerű lépés

Ez a mini szerver ingyenes Cloudflare Workers + SQLite Durable Objects csomagon fut (`0 Ft`, bankkártya nem szükséges, nem alszik el tétlenség után sem).

### 1. Függőségek telepítése
```bash
cd cloudflare-worker
npm install
```

### 2. Bejelentkezés és feltöltés Cloudflare-re
```bash
npx wrangler login
npx wrangler deploy
```
A böngészőben csak jóvá kell hagynod a belépést. A parancs végén kiír egy ehhez hasonló címet:
`https://faaaaamilyster-relay.<te-neved>.workers.dev`

### 3. A cím megadása az appban (két lehetőség)
- **Azonnal kipróbálhatóan (újraépítés nélkül):** Nyisd meg a Faaaaamilyster appban a **Beállítások (⚙️) → Többtelefonos kapcsolat** részt, másold be a fenti címet (vagy `wss://...` formában), és nyomj a **Kapcsolat tesztelése** gombra.
- **Véglegesen minden játékosnak:** Add hozzá a `.env` fájlhoz (és GitHubon a `Settings → Secrets and variables → Actions → VITE_CLOUDFLARE_WS_URL` alá):
  ```env
  VITE_CLOUDFLARE_WS_URL=wss://faaaaamilyster-relay.<te-neved>.workers.dev
  ```
  Ezután egy `git push` automatikusan beépíti a GitHub Pages weboldalba és az APK-ba is.

# Faaaaamilyster — Telepítési és Használati Útmutató

Üdv a **Faaaaamilyster** családi zenei társasjátékban! 🎉  
Már **akár 10 fővel**, több összekevert Spotify lejátszási listával (duplikátumszűréssel), menetközbeni csatlakozással és teljes **iPhone + Android böngészős (GitHub Pages PWA)** támogatással!

---

## 1. GitHub Pages webes verzió (iPhone Safari + Android Chrome — lejárat nélkül!)

A projekt előkészített **GitHub Actions** munkafolyamatot tartalmaz (`.github/workflows/deploy-pages.yml`), amellyel az alkalmazás ingyenesen, **7 napos Apple-lejárat nélkül** fut bármely iPhone és Android böngészőben, és teljes mértékben kompatibilis az androidos `.apk` szobáival:

1. Hozz létre egy új repository-t GitHubon **`Faaaaamilyster`** néven *(Pages ingyenes fióknál Public repo esetén elérhető)*.
2. GitHubon nyisd meg a tárolóban: **Settings → Secrets and variables → Actions → New repository secret**:
   - Név: `VITE_SPOTIFY_CLIENT_ID`
   - Érték: a saját Spotify Client ID-d *(pl. `4ec8a2d00dcc4bfa981d9d7b373bfc31`)*.
3. Nyisd meg a **Settings → Pages** menüt, és a **Source** résznél válaszd: **GitHub Actions**.
4. Töltsd fel a mappából a kódot (`git push -u origin main`). Néhány perc múlva az app élő lesz ezen a címen:
   `https://<github-felhasznaloneved>.github.io/Faaaaamilyster/`
   *(Ha a GitHub felhasználóneved nem `kobalint`, frissítsd a `.env` fájlban a `VITE_PUBLIC_APP_URL` sort és fordítsd újra az APK-t a `./scripts/build-android-apk.sh` paranccsal, hogy az Android APK QR-kódja is a pontos címedre mutasson!)*
5. **Spotify Developer Dashboard → Redirect URIs**: Add hozzá pontosan ezt a címet is (záró `/` jellel!):
   - `https://<github-felhasznaloneved>.github.io/Faaaaamilyster/`
   *(Így iPhone-ról és Android böngészőből is lehet Spotify-jal **szobát hostolni**, vendégként pedig még belépni sem kell!)*

### Telepítés iPhone-ra (Főképernyőre — ajánlott)
1. Nyisd meg a GitHub Pages címet **Safariban**.
2. Koppints alul a **Megosztás** ikonra → **„Főképernyőhöz adás”**.
3. Teljes képernyős, alkalmazásszerű ikonként nyílik meg és soha nem jár le.

*(Alternatív natív iOS `.ipa` továbbra is letölthető a **Build Installers** GitHub Actions munkafolyamatból Sideloadly/AltStore számára.)*

---

## 2. Telepítés Androidra (`.apk` fájlból vagy Chrome-ból)

- **Android APK:** A kész telepítő a `dist-installers/Faaaaamilyster.apk` útvonalon van. Küldd át telefonra, koppints rá és engedélyezd a telepítést.
- **Android Chrome PWA:** Nyisd meg a GitHub Pages URL-t Chrome-ban → három pont → **„Alkalmazás telepítése” / „Hozzáadás a kezdőképernyőhöz”**. Az APK-s Android, az iPhone Safari és az Android Chrome játékosai **gond nélkül játszanak ugyanabban a szobában**!

---

## 3. Többtelefonos Wi-Fi játék & Menetközbeni csatlakozás (2–10 fő)

1. **Házigazda:** **„Többtelefonos játék (Wi-Fi)” → „Szoba indítása”**.
   - Csak a Házigazdának kell Spotify Premium fiókkal belépnie!
   - Kapsz egy **4 karakteres szobakódot**, **QR-kódot** és egy másolható **meghívó linket** (ami iPhone-on egyből a GitHub Pages szobába nyílik meg).
   - Jelölj ki egy vagy akár **több lejátszási listát egyszerre** — az azonos számokat a rendszer automatikusan kiszűri (megtartva a régebbi kiadási évet).
2. **Vendégek (iPhone / Android):** QR beolvasása vagy **„Csatlakozás kóddal”**. Spotify belépés nekik nem szükséges.
3. **Menetközbeni csatlakozás:** Ha valaki a játék elindulása *után* írja be a szobakódot, a Házigazda telefonján megjelenik egy **Csatlakozási kérelem** kártya, ahol a `- / +` gombokkal megadható, **hány kezdőkártyával** szálljon be a későn érkező játékos, majd **Elfogadás** után azonnal játékba lép!

---

## 4. Spotify beállítások & Közös listák megosztása

A Spotify 2026-os fejlesztői szabályai szerint a játék a **saját Spotify alkalmazásodon** keresztül csatlakozik (**Spotify Premium** fiókkal):

1. **[Spotify Developer Dashboard](https://developer.spotify.com/dashboard)** → **Redirect URIs**:
   - `faaaaamilyster://callback` *(Android / iOS natív app)*
   - `https://<github-felhasznaloneved>.github.io/Faaaaamilyster/` *(iPhone Safari / Android Chrome PWA)*
   - `http://127.0.0.1:5173/` *(helyi böngészős fejlesztői teszthez)*
2. **Mothers/Friends listáinak keverése (2026-os Spotify API szabály):**
   - Idegen, csak „Nyilvános” (Public) külső listák dalait a Spotify 2026-ban gyakran blokkolja más fejlesztői appokból.
   - Ha egy családtag a **saját listáját** szeretné beletenni a közös keverésbe, egyszerűen kapcsolja be a Spotify-ban a listáján a **„Közös lista / Invite collaborators”** funkciót (vagy küldje el a meghívó/lista linkjét és te illeszd be a „Saját vagy megosztott lista link...” mezőbe — az app megjegyzi!).
3. **User Management:** Ha másik családtag *saját* Spotify-jal szeretne **Házigazda** lenni, add hozzá az e-mail címét a Dashboard → **User Management** fülén (max. 5 fő). Vendégként bárki játszhat hozzáadás nélkül!

---

## 5. Helyi fordítás és tesztelés

Android APK újrafordítása helyben:
```bash
./scripts/build-android-apk.sh
```

Helyi böngészős indítás:
```bash
npm run dev
```
*(Spotify miatt mindig `http://127.0.0.1:5173/` címen nyisd meg, ne `localhost`-on!)*

# Backend + Clerk-Login + Admin-Dashboard — Design

## Ziel

Der Lüftungsgitterkonfigurator ist aktuell eine reine Client-Side Vite/React-SPA ohne
Backend. Jeder Nutzer kann über „Preise konfigurieren“ (`App.tsx`, `PriceDialog.tsx`)
die Kalkulationswerte selbst einsehen und ändern; die Berechnung (`calculatePrice` in
`src/pricing.ts`) läuft vollständig im Browser.

Diese Spec führt ein:

- **Clerk-Login** (bestehende Produktions-Instanz, gemeinsamer Nutzerpool mit einem
  anderen Projekt der Firma) — optional, der Konfigurator bleibt ohne Login nutzbar.
- Ein **Backend** auf Vercel (Serverless Functions unter `/api`), das die
  Preiskalkulation serverseitig ausführt, sodass Formeln und Preiswerte nicht mehr im
  Client-Bundle sichtbar sind.
- **Supabase** als Datenbank für die Preiswerte, ausschließlich serverseitig über den
  Service-Role-Key angesprochen.
- Einen **Admin-Dashboard-Button unten links**, sichtbar wenn der eingeloggte Nutzer
  `publicMetadata.role === "admin"` hat, der zu `/dashboard` navigiert — dort pflegen
  Admins die Preiswerte.

## Out of scope

- Login-Pflicht für den normalen Konfigurator (bleibt frei nutzbar).
- Verwaltung weiterer Admin-Funktionen (Auftragsverwaltung, Nutzerverwaltung) — nur
  Preispflege ist aktuell Teil dieser Spec; weitere Backend-Funktionen folgen als
  eigene Specs.
- Migration auf ein neues Frontend-Framework (Next.js o.ä.) oder React-Router.

## Architektur

```
Browser (Vite SPA, unverändert gehostet auf Vercel)
 ├─ "/"         → App.tsx (Konfigurator, frei nutzbar, unverändert bis auf Kalkulation)
 └─ "/dashboard" → AdminDashboard.tsx (neu, nur sinnvoll nutzbar für eingeloggte Admins)

Vercel Serverless Functions ("Backend")
 ├─ /api/calculate-price   (öffentlich, kein Auth)
 └─ /api/admin/prices      (geschützt: Clerk-Token + role === "admin")

Supabase (Postgres)
 └─ Preiswerte-Tabelle, nur von den Vercel-Functions über den Service-Role-Key
    gelesen/geschrieben (kein Zugriff direkt vom Client, kein RLS nötig)
```

Routing ist bewusst minimal: kein `react-router`, sondern ein einfacher Pfad-Check in
`main.tsx` (`window.location.pathname === '/dashboard'`), der entweder `<App/>` oder
`<AdminDashboard/>` rendert. Für zwei weitgehend unabhängige Ansichten ist eine
vollwertige Router-Bibliothek unnötig (YAGNI).

## Komponenten

**Frontend (`src/`)**
- `main.tsx`: wird um `<ClerkProvider publishableKey={...}>` erweitert; Pfad-Switch
  zwischen `App` und neuem `AdminDashboard`.
- `AuthCorner.tsx` (neu): unten links, zeigt Clerk `<SignInButton>` / `<UserButton>`;
  zusätzlich einen „Dashboard“-Button, wenn `user?.publicMetadata?.role === "admin"`
  (via `useUser()`). Wird sowohl in `App.tsx` als auch `AdminDashboard.tsx` eingebunden.
- `App.tsx`: Button „Preise konfigurieren“ und `PriceDialog`-Aufruf werden entfernt;
  die Kalkulation in Abschnitt 06 ruft stattdessen `POST /api/calculate-price` auf.
- `AdminDashboard.tsx` (neu): lädt Preiswerte via `GET /api/admin/prices`, zeigt ein
  Formular analog zum bisherigen `PriceDialog` (gleiche `PRICE_GROUPS`-Struktur aus
  `pricing.ts`), speichert via `PUT /api/admin/prices`. Nicht-Admins / nicht
  eingeloggte Nutzer sehen hier einen Hinweis statt des Formulars.
- `src/pricing.ts`: bleibt bestehen als gemeinsames Modul. `calculatePrice()` wird nur
  noch von der Serverless Function importiert, nicht mehr von `App.tsx` — dadurch
  fällt die eigentliche Berechnungslogik beim Tree-Shaking aus dem Client-Bundle.
  `PRICE_GROUPS`, `newPriceSettings`, `priceSettingsError` bleiben von Dashboard und
  Function gemeinsam genutzt (reine Metadaten/Validierung, nicht sensibel).

**Backend (`api/`, neu)**
- `api/calculate-price.ts`: nimmt `{ width, height, wireGrid, surface, count,
  accessories }` entgegen, lädt `PriceSettings` aus Supabase, ruft `calculatePrice(...)`
  auf, gibt `PriceCalculation` zurück. Kein Auth-Check.
- `api/admin/prices.ts`: `GET` liefert aktuelle `PriceSettings` aus Supabase, `PUT`
  schreibt sie. Beide Methoden verifizieren zuerst per `@clerk/backend`
  (`authenticateRequest`) das mitgeschickte Clerk-Session-Token, laden den Nutzer und
  prüfen `publicMetadata.role === "admin"`.
- `api/_lib/supabase.ts`: erstellt den Supabase-Client mit Service-Role-Key aus
  Env-Variablen — wird nur serverseitig importiert.

**Supabase**
- Neues Projekt. Eine Tabelle für die Preiswerte (Struktur orientiert an
  `PriceSettings`/`PRICE_GROUPS`, z. B. eine Zeile mit allen Preisfeldern oder
  Key-Value-Zeilen — Detailentscheidung in der Implementierung).
- Zugriff ausschließlich über den Service-Role-Key aus den Vercel-Functions; kein
  direkter Client-Zugriff, daher kein Third-Party-Auth/RLS-Setup nötig.

**Env-Variablen (Vercel)**
- `VITE_CLERK_PUBLISHABLE_KEY` (Client), `CLERK_SECRET_KEY` (Server) — aus der
  bestehenden Produktions-Clerk-Instanz.
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (Server, aus dem neuen Supabase-Projekt).

## Datenfluss

**Öffentliche Kalkulation:** Nutzer befüllt Konfigurator → Abschnitt 06 löst
`POST /api/calculate-price` aus → Function liest `PriceSettings` aus Supabase → ruft
`calculatePrice(...)` auf → gibt `PriceCalculation` zurück → Anzeige/PDF-Export wie
bisher, nur gespeist aus der Server-Antwort statt lokaler Berechnung.

**Admin-Preispflege:** Admin meldet sich über `AuthCorner` an → `publicMetadata.role
=== "admin"` wird erkannt → Dashboard-Button erscheint → Navigation zu `/dashboard` →
`GET /api/admin/prices` lädt aktuelle Werte (Clerk-Token im `Authorization`-Header via
`getToken()`) → Admin bearbeitet Formular → `PUT /api/admin/prices` speichert nach
Supabase.

**Auth-Prüfung pro Admin-Request:** Token verifizieren (`authenticateRequest`) → User
laden → `publicMetadata.role === "admin"` prüfen → erst dann Supabase-Zugriff mit
Service-Role-Key. Fehlt eines davon, bricht die Function vor jedem Datenbankzugriff ab.

## Fehlerbehandlung

- `/api/calculate-price`: Eingabevalidierung wie bisher (`dimensions.ts`,
  `priceSettingsError`); fehlende Pflichtpreise in Supabase oder ungültige Eingabe →
  `400` mit Klartextmeldung. Frontend zeigt „Kalkulation nicht möglich: …“ statt
  stillem Fehlschlag.
- `/api/admin/prices`: kein/ungültiges Token → `401`; eingeloggt aber nicht Admin →
  `403`; Supabase-Fehler → `500` mit Meldung. Dashboard zeigt dies als Inline-Fehler.
- Schlägt der Fetch selbst fehl (Netzwerk, Function down), zeigt die UI eine
  Fehlermeldung statt eines hängenden Ladezustands. Es gibt keinen Fallback auf lokale
  Berechnung mehr — die entfällt mit dieser Spec vollständig.

## Testing

- `pricing.test.ts` bleibt unverändert gültig (reine Funktion, Importpfad gleich).
- Neue Vitest-Tests für `api/calculate-price.ts` (gemockter Supabase-Client: Erfolg,
  fehlende Preisdaten, ungültige Eingabe) und `api/admin/prices.ts` (gemockte
  Clerk-Verifikation: 401/403/200-Pfade; gemockter Supabase-Client für Lesen/Schreiben).
- Keine Tests gegen echtes Supabase/Clerk in CI — alles über injizierte/gemockte
  Clients, damit Tests ohne Secrets laufen.

## Offene Detailentscheidungen für die Implementierung

- Exakte Tabellenstruktur in Supabase (eine Zeile mit allen Feldern vs. Key-Value-
  Zeilen) — beides erfüllt die Anforderungen, Entscheidung fällt beim Schreiben der
  Migration.
- Clerk-Paketwahl (`@clerk/react` vs. `@clerk/clerk-react`) wird beim Implementieren
  anhand der dann aktuellen Clerk-Doku final geprüft.

# CaptionIt

CaptionIt és un joc de festa multijugador en temps real: els jugadors entren en una sala, responen a una frase o imatge, voten les respostes dels altres i sumen punts fins al podi final.

## Arquitectura (Opció B)

- **Backend propi:** Java 25 + Spring Boot 4.2.1 (`backend/`). Exposa una API REST sota `/captionit/api/*`, calcula les fases i la puntuació al servidor i publica esdeveniments SSE per sala.
- **Sessions:** cada jugador rep una cookie `captionit_session` `HttpOnly`, `Secure`, `SameSite=Lax` i `Path=/captionit`. A PostgreSQL només es desa el hash SHA-256 del token.
- **Base de dades:** PostgreSQL 17. El rol d'aplicació `captionit_app` té permisos mínims, RLS activat i cap accés anònim. No es despleguen PostgREST, `anon`, `authenticator`, JWT, Swagger ni pgAdmin.
- **Temps real:** SSE autenticat i filtrat per sala (`/captionit/api/events`). Els esdeveniments només porten el nom i `{}`; cada client refresca el seu estat amb la cookie de sessió.
- **Frontend:** Vite multi-pàgina amb `base: '/captionit/'` (`frontend/`). Totes les crides són de mateix origen a `/captionit/api/*`.
- **Producció al homelab:** `https://amartorells.duckdns.org/captionit/` (Caddy públic → `captionit-web` i `captionit-api`). La ruta LAN `http://captionit.homelab:8080` només redirigeix a HTTPS.

## Executar en local amb Docker Compose

Requisits: Docker Desktop amb Docker Compose v2 i Git.

1. Clona el repositori i entra-hi:

   ```sh
   git clone https://github.com/Andreu-Martorell-Serra/CaptionIt.git
   cd CaptionIt
   ```

2. Crea el fitxer d'entorn local:

   ```sh
   cp .env.example .env
   ```

   Substitueix els dos valors d'exemple per secrets aleatoris diferents (per exemple, `openssl rand -hex 32`). `POSTGRES_PASSWORD` és del superusuari local i `CAPTIONIT_APP_PASSWORD` és del rol `captionit_app`. Mantén `.env` privat; Git l'ignora.

3. Construeix i aixeca els serveis:

   ```sh
   docker compose up --build -d
   ```

4. Obre el joc a <http://localhost:5173/captionit/>.

Els scripts de `backend/initdb/` només s'executen quan PostgreSQL crea un volum nou. En una instal·lació existent no es migren automàticament: fes una còpia abans de canviar credencials o l'esquema.

## Adreces locals

| Servei | Adreça |
| --- | --- |
| Joc (Vite) | <http://localhost:5173/captionit/> |
| API Java | <http://localhost:8080/captionit/api/health> |
| PostgreSQL | `localhost:5432` |

Tots els ports publicats s'enllacen a `127.0.0.1` i són només per a desenvolupament. Aquesta configuració no inclou HTTPS, backups ni gestió de secrets de producció.

## Ordres útils

```sh
docker compose ps
docker compose logs -f
docker compose down
```

Aturar els serveis no esborra el volum de la base de dades.

## Desenvolupament del frontend sense Docker

El frontend requereix Node.js 22.12 o superior. El backend ha d'escoltar a `http://localhost:8080` (amb el context `/captionit`):

```sh
cd frontend
npm ci
npm run dev
```

Vite serveix el joc a <http://localhost:5173/captionit/> i reenvia `/captionit/api/*` cap al backend. Es pot canviar el destí amb `VITE_PROXY_TARGET`.

Per al backend cal JDK 25 i Maven 3.9+:

```sh
cd backend
mvn test
mvn spring-boot:run
```

## Flux de joc

- Crea una sala i configura la modalitat, les rondes, el límit de jugadors i la durada.
- Els jugadors envien respostes privades.
- Els jugadors voten respostes escrites per una altra persona.
- Es mostren les puntuacions de la ronda i, al final, el podi.
- Els reptes de frase i imatge surten de `backend/initdb/07-content.sql`.

## Seguretat i operació

- Validació d'entrades, límit de cos de 16 KB, rate limit per IP (600 peticions/minut i 60/minut per crear sala o unir-s'hi), capçaleres de seguretat i cookies sense accés des de JavaScript.
- Les comprovacions de pertinença a la sala, amfitrió, fase, torn i vot es fan sempre al servidor.
- Les connexions SSE estan autenticades, es tanquen quan la sala s'esborra i tenen un màxim per usuari.
- Les sessions caducades es netegen periòdicament; els vots també tenen una salvaguarda a PostgreSQL.
- No exposar mai el port 8080 del backend directament a Internet: en producció només hi ha d'arribar Caddy.

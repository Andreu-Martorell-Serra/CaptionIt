# CaptionIt

CaptionIt is a real-time multiplayer party game. Players join a room, respond to a prompt or caption an image, then vote for their favorite answers.

## Run locally with Docker Compose

### Requirements

- Docker Desktop with Docker Compose v2
- Git

### Start the app

1. Clone the repository and enter the project folder:

   ```sh
   git clone https://github.com/Andreu-Martorell-Serra/CaptionIt.git
   cd CaptionIt
   ```

2. Create your local environment file:

   ```sh
   cp .env.example .env
   ```

   Replace the sample values in `.env` before starting. Use separate random secrets (for example, generate URL-safe values with `openssl rand -hex 32`). The PostgreSQL password must contain only URL-safe characters because it is embedded in the PostgREST connection URL. Keep `.env` private; it is excluded from Git.

3. Build and start the services:

   ```sh
   docker compose up --build -d
   ```

4. Open the game at <http://localhost:5173>.

The database initialization scripts run only when PostgreSQL creates a new data volume. For a fresh installation, Docker Compose creates the volume automatically. Existing data volumes are not migrated automatically; back up existing data before changing credentials or database setup.

## Local service addresses

| Service | Address |
| --- | --- |
| Game | <http://localhost:5173> |
| PostgREST API | <http://localhost:3000> |
| Server-Sent Events API | <http://localhost:3001> |
| Swagger UI | <http://localhost:8084> |
| pgAdmin | <http://localhost:8083> |
| PostgreSQL | `localhost:5432` |

All published ports bind to localhost and are intended for local development. This Compose configuration is not a production deployment: it does not provide production authentication, HTTPS, backups, or deployment-grade secret management. Do not expose these services to the public internet as-is.

## Useful commands

```sh
docker compose ps
docker compose logs -f
docker compose down
```

Stopping the services does not remove the database volume.

## Frontend development without Docker

The frontend requires Node.js 22.12 or newer:

```sh
cd frontend
npm ci
npm run dev
```

When running only the frontend this way, start the database, PostgREST, and SSE services separately, or keep the Compose stack running.

## Game flow

- Create a room and configure the game mode, rounds, player limit, and round duration.
- Players submit answers privately.
- Players vote for answers written by someone else.
- Scores are shown after each round, followed by a final podium.

Phrase and image prompts are loaded from `backend/initdb/07-content.sql`.

# SkillLink (FixMe) — Dockerized Appointment & Service Booking System

> **IT 120 – Integrative Programming and Technologies 2 (Final Project)**  
> **Caraga State University — College of Computing and Information Sciences**  
> **Option 1:** Containerization and Deployment of an Existing Web-Based System Using Docker

**SkillLink** (*FixMe*) is a web-based local service marketplace and appointment booking platform built with **Laravel 12**, **React 19 (Inertia.js)**, **Tailwind CSS v4**, and **MySQL 8.0**. Customers can discover local service providers across pilot areas in Agusan del Norte (Butuan City, Buenavista, and Cabadbaran City), compare real-time slot availability, schedule appointments, message providers, and leave verified post-service reviews.

---

## Table of Contents

1. [Key Features](#key-features)
2. [Technologies Used](#technologies-used)
3. [Software Design Pattern: Strategy Pattern](#software-design-pattern-strategy-pattern)
4. [Docker Architecture (Multi-Container)](#docker-architecture-multi-container)
5. [Prerequisites](#prerequisites)
6. [Quick Start with Docker Compose](#quick-start-with-docker-compose)
7. [Demo Accounts](#demo-accounts)
8. [Docker CLI & Container Lifecycle Commands](#docker-cli--container-lifecycle-commands)
9. [Environment Variables & Volume Persistence](#environment-variables--volume-persistence)
10. [Running Automated Tests](#running-automated-tests)

---

## Key Features

- **Service Discovery & Geographic Pinning:** Search 18+ service categories (*Plumbing, Electrical, Carpentry, Air Conditioning, Computer Services*, etc.) within pilot service areas.
- **Interchangeable Provider Ranking (Strategy Pattern):** Switch dynamically between **Balanced (Proximity & Slot Availability)**, **Top Rated First**, and **Nearest Distance First** ranking algorithms.
- **Appointment Scheduling & Slot Locking:** Real-time working-hours validation, conflict-free 2-hour booking slots, and transactional booking creation.
- **End-to-End Booking Lifecycle:** Create, view, approve/decline, message in-thread, mark completed, and submit verified star ratings.
- **TESDA Qualification Screening & Review:** Optional provider credential submission and administrative verification workflow.

---

## Technologies Used

| Layer | Technology |
|---|---|
| Backend Framework | PHP 8.3, Laravel 12 |
| Frontend UI | React 19, Inertia.js 2, Tailwind CSS v4, Vite 7, Leaflet Maps |
| Database Service | MySQL 8.0 (Docker Compose) / SQLite (standalone fallback & testing) |
| Web Server | Apache 2.4 (`mod_rewrite`) inside `php:8.3-apache` |
| Containerization | Docker Engine (Multi-Stage `Dockerfile`) & Docker Compose v2/v5 |

---

## Software Design Pattern: Strategy Pattern

To satisfy the **Software Design Pattern** requirement meaningfully in production code, SkillLink implements the **Strategy Pattern** for ranking candidate service providers during appointment discovery:

- **Strategy Interface:** `app/Services/Ranking/ProviderRankingStrategyInterface.php`
- **Concrete Strategies:**
  1. `BalancedRankingStrategy` (`balanced`) — Weighs geographic proximity (up to 60 pts) and requested appointment slot availability (+40 pts).
  2. `TopRatedRankingStrategy` (`top_rated`) — Prioritizes verified customer rating average, review count, and slot availability.
  3. `NearestDistanceRankingStrategy` (`nearest`) — Orders providers strictly by shortest straight-line distance from the customer's job location pin.
- **Context Class:** `app/Services/ProviderRanking.php` — Resolves the selected strategy at runtime without `if/else` branching over scoring formulas.
- **Controller & UI Integration:** `app/Http/Controllers/ProviderSuggestionController.php` and `resources/js/Components/ProviderRankingStrategyFilter.jsx` allow customers to switch strategies live in the browser.

---

## Docker Architecture (Multi-Container)

```text
[ Web Browser (http://localhost:8080) ]
                 │
                 ▼  Port Mapping (Host 8080 -> Container 8000)
┌─────────────────────────────────────────┐
│  skilllink-app (PHP 8.3 + Apache + UI)  │───► Volume: skilllink_storage_data
└─────────────────────────────────────────┘
                 │
                 ▼  Bridge Network (skilllink-network, TCP 3306)
┌─────────────────────────────────────────┐
│  skilllink-db  (MySQL 8.0 Database)     │───► Volume: skilllink_mysql_data
└─────────────────────────────────────────┘
```

---

## Prerequisites

- **Docker Desktop** (Windows / macOS) or **Docker Engine + Docker Compose Plugin** (Linux)
- **Git** (to clone the repository)

Verify your Docker installation:

```bash
docker --version
docker compose version
```

---

## Quick Start with Docker Compose

1. **Clone the repository (`it120-docker` branch) and enter the project directory:**

   ```bash
   git clone -b it120-docker https://github.com/junaleagallogo18-hue/SkillLink.git
   cd SkillLink
   ```

2. **(Optional) Create a local `.env` file from `.env.example` to customize ports or database credentials:**

   ```bash
   cp .env.example .env
   ```
   *(Note: `.env` is gitignored so secret keys and passwords are never exposed in the repository. `docker-compose.yml` also provides safe local development defaults out of the box.)*

3. **Build and launch the multi-container application:**

   ```bash
   docker compose up --build -d
   ```

4. **Check running services and initialization logs:**

   ```bash
   docker compose ps
   docker compose logs -f app
   ```
   On startup, `docker/entrypoint.sh` automatically waits for MySQL health checks, generates a persistent `APP_KEY` (stored in the `skilllink_storage_data` volume), runs `php artisan migrate --force`, and seeds the service catalog and demo accounts.

```bash
# Multi-container port mapping: Host 8080 -> Container 8000 (default)
docker compose up --build -d
```

Visit **[http://localhost:8080](http://localhost:8080)**

---

## Demo Accounts

When `SEED_DEMO_DATA=true` (enabled by default), `DockerDemoSeeder` provisions ready-to-test accounts in **Butuan City**:

| Role | Email | Password | Highlights |
|---|---|---|---|
| **Customer** | `client@skilllink.test` | `password` | Pre-configured Butuan City profile ready to search & book appointments |
| **Provider (Balanced #1)** | `provider@skilllink.test` | `password` | *Butuan ReadyFlow Services* — Open daily 07:00–20:00 (~3.5 km) |
| **Provider (Top Rated #1)** | `toprated@skilllink.test` | `password` | *Caraga Master Plumbers* — 5.0 ★ verified rating across 2 reviews |
| **Provider (Nearest #1)** | `nearest@skilllink.test` | `password` | *Agusan QuickFix Plumbing* — Closest to Butuan Centro (~0.1 km) |

**To see the Strategy Pattern live:** Log in as `client@skilllink.test`, choose **Plumbing**, confirm a job pin in **Butuan City** (with a weekday morning time such as `09:00`), and switch the **Ranking strategy** dropdown between *Balanced*, *Top Rated First*, and *Nearest Distance First*.

---

## Docker CLI & Container Lifecycle Commands

### Multi-Container Operations (Docker Compose)

```bash
# Build and start all services in detached mode
docker compose up --build -d

# Display running Compose services and port mappings
docker compose ps

# View container logs
docker compose logs app
docker compose logs db

# Stop and remove containers while preserving named volumes (database data persists!)
docker compose down
```

### Single-Container Image Build & Lifecycle Operations

The `Dockerfile` also supports standalone execution (automatically falling back to an internal SQLite database when `DB_CONNECTION` is not set to `mysql`):

```bash
# 1. Build the application image manually
docker build -t skilllink-app .

# 2. List local Docker images
docker images

# 3. Run a standalone container mapping host port 8081 to container port 8000
docker run -d --name skilllink-standalone -p 8081:8000 skilllink-app

# 4. Display running and all containers
docker ps
docker ps -a

# 5. View logs and inspect container metadata
docker logs skilllink-standalone
docker inspect skilllink-standalone

# 6. Stop, start, and remove the standalone container
docker stop skilllink-standalone
docker start skilllink-standalone
docker stop skilllink-standalone
docker rm skilllink-standalone
```

---

## Environment Variables & Volume Persistence

- **Environment Variables:** Configured in `docker-compose.yml` and `.env.example` (`APP_PORT`, `DOCKER_DB_DATABASE`, `DOCKER_DB_USERNAME`, `DOCKER_DB_PASSWORD`, `SEED_DEMO_DATA`, `GEMINI_API_KEY`). No production passwords or API keys are committed to Git.
- **Persistent Volumes:**
  - `skilllink_mysql_data` (`/var/lib/mysql`) — Persists all users, appointments, messages, and reviews across container restarts and `docker compose down` / `up` cycles.
  - `skilllink_storage_data` (`/var/www/html/storage/app`) — Persists uploaded files and the generated `.app_key`.

Inspect volumes via CLI:

```bash
docker volume ls
docker volume inspect fixme_skilllink_mysql_data
```

---

## Running Automated Tests

Execute the PHPUnit feature and Strategy Pattern test suite directly inside the running `skilllink-app` container:

```bash
docker exec -e APP_ENV=testing -e DB_CONNECTION=sqlite -e DB_DATABASE=:memory: -e SESSION_DRIVER=array -e CACHE_STORE=array skilllink-app php artisan test --filter=ProviderRanking
```

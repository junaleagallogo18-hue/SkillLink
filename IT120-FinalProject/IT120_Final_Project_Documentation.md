# IT 120 – Integrative Programming and Technologies 2 (Final Project)

**Caraga State University — College of Computing and Information Sciences**  
**1st Semester, A.Y. 2026–2027**

## Project Title: SkillLink (FixMe) — Containerization and Deployment of a Web-Based Appointment and Local Service Booking System Using Docker

- **Project Option:** Option 1 — Containerize an Existing Website/System (Appointment & Service Booking System)
- **Group Members:** Lloyd Bill Lariosa (Leader), Ivy Tabada, Junalea Mhae Gallogo

---

## 1. System Overview

**SkillLink** (*FixMe*) is a full-stack web-based appointment scheduling and local service marketplace designed for communities in Agusan del Norte (*Butuan City, Buenavista, and Cabadbaran City*). The platform connects households and customers seeking skilled local services (*Plumbing, Electrical, Carpentry, Air Conditioning & Refrigeration, Appliance Repair, Computer Services*, and 12 additional categories) with verified service providers.

For this **IT 120 Final Project**, SkillLink is packaged, configured, and deployed as a portable **multi-container Docker application** consisting of an Apache/PHP 8.3 web application container (with pre-compiled React 19 + Inertia.js frontend assets) and a persistent **MySQL 8.0** database container connected over an isolated Docker Compose bridge network.

### Core Functional Features (CRUD & Appointment Lifecycle)

1. **Create Records:**
   - User registration and onboarding for **Customers** and **Service Providers** (`RepairerProfile`, `RepairerAvailability`, service areas, and skills).
   - **Appointment Booking Creation** (`POST /bookings`) with transactional slot locking, 2-hour booking windows, and geographic service-area validation.
   - Real-time booking chat messages and post-completion 1–5 star customer reviews.
2. **Read / View Records:**
   - Service catalog exploration and dynamic **Provider Discovery** (`POST /provider-suggestions`) powered by interchangeable **Strategy Pattern** ranking algorithms.
   - Customer and Provider booking dashboards (*Upcoming, Active, Pending, and Completed History*) plus real-time notification feeds.
3. **Update Records:**
   - Provider weekly availability schedules, profile bios, served municipalities, and booking workflow transitions (*Pending → Confirmed/Approved → Completed → Client Accepted*).
4. **Delete / Cancel Records:**
   - Canceling pending booking requests, clearing availability windows, and managing qualification submissions.

---

## 2. Technologies Used

| Component | Technology & Version | Role in System |
|---|---|---|
| **Backend Framework** | PHP 8.3, Laravel 12 | Routing, authentication, validation, Eloquent ORM, Strategy Pattern ranking engine |
| **Frontend Stack** | React 19, Inertia.js 2, Tailwind CSS v4, Vite 7 | Single-page interactive dashboard, provider discovery filters, Leaflet map pinning |
| **Web Server** | Apache HTTP Server 2.4 (`php:8.3-apache`) | Serves compiled assets and routes HTTP requests to `public/index.php` on container port `8000` |
| **Database Service** | MySQL 8.0 (`mysql:8.0`) | Relational storage for users, profiles, skills, availabilities, bookings, messages, and reviews |
| **Containerization** | Docker Engine 29.10 & Docker Compose v5 | Multi-stage image build, multi-container orchestration, port mapping, networking, and volumes |

---

## 3. Software Design Pattern Implementation

### 3.1 Selected Design Pattern

**Strategy Design Pattern** (*Behavioral Design Pattern*), integrated alongside Laravel's **Model–View–Controller (MVC)** architecture.

### 3.2 Purpose

The **Strategy Pattern** defines a family of interchangeable algorithms, encapsulates each algorithm into a separate class implementing a common interface, and allows the active algorithm to be selected and swapped dynamically at runtime without altering the client or context class that uses it.

### 3.3 Reason for Selection

In an appointment and service booking platform like **SkillLink**, ranking candidate service providers is a core business operation with multiple valid criteria:
- A customer booking a scheduled maintenance visit wants a **balanced score** combining reasonable proximity and an **open time slot** at their preferred hour.
- A customer hiring for delicate or high-trust work wants the **highest-rated provider** based on verified customer reviews.
- A customer facing an urgent repair wants the **nearest provider** by geographic distance.

Without the Strategy Pattern, `ProviderRanking` would accumulate rigid `if / elseif / else` branches mixing multiple scoring formulas and sorting comparators inside one monolithic method. Using the Strategy Pattern isolates each ranking algorithm behind `ProviderRankingStrategyInterface`, keeping each formula cohesive, independently testable, and open for extension.

### 3.4 Implementation in SkillLink

The Strategy Pattern is implemented across five source files in the repository:

1. **Strategy Interface (`app/Services/Ranking/ProviderRankingStrategyInterface.php`):** Declares the contract shared by all ranking algorithms: `key()`, `label()`, `calculateScore(...)`, and `compare(array $a, array $b)`.
2. **Concrete Strategy 1 (`app/Services/Ranking/BalancedRankingStrategy.php`):** Computes `60 * max(0, 1 - distance / range) + (40 if slot available)` and sorts by score, proximity, and display name.
3. **Concrete Strategy 2 (`app/Services/Ranking/TopRatedRankingStrategy.php`):** Computes `(averageRating / 5.0) * 70 + min(15, reviewCount * 3) + (15 if available)` and prioritizes highest verified star rating and review volume first.
4. **Concrete Strategy 3 (`app/Services/Ranking/NearestDistanceRankingStrategy.php`):** Computes `100 * max(0, 1 - distance / range)` and orders providers strictly from shortest to farthest distance in kilometers, using slot availability as a tie-breaker.
5. **Context Class (`app/Services/ProviderRanking.php`):** Registers the concrete strategies, resolves the requested strategy via `resolveStrategy(?string $strategyKey)`, and delegates both candidate scoring and sorting to the resolved strategy instance.
6. **Controller & UI Client (`ProviderSuggestionController.php` & `ProviderRankingStrategyFilter.jsx`):** Validates the incoming `strategy` parameter (`balanced`, `top_rated`, or `nearest`) from the React dashboard dropdown and returns the dynamically ordered provider list.

### 3.5 Code Implementation

#### Strategy Interface (`app/Services/Ranking/ProviderRankingStrategyInterface.php`)

```php
namespace App\Services\Ranking;

interface ProviderRankingStrategyInterface
{
    public function key(): string;

    public function label(): string;

    public function calculateScore(
        ?float $distanceKm,
        ?bool $available,
        ?float $averageRating,
        int $reviewCount,
        float $rangeKm
    ): float;

    public function compare(array $a, array $b): int;
}
```

#### Concrete Strategy Example (`app/Services/Ranking/TopRatedRankingStrategy.php`)

```php
class TopRatedRankingStrategy implements ProviderRankingStrategyInterface
{
    public function key(): string { return 'top_rated'; }

    public function label(): string { return 'Top Rated First'; }

    public function calculateScore(
        ?float $distanceKm, ?bool $available, ?float $averageRating, int $reviewCount, float $rangeKm
    ): float {
        $ratingPoints = $averageRating === null ? 0 : ($averageRating / 5.0) * 70;
        $volumePoints = min(15, $reviewCount * 3);
        $availabilityPoints = $available ? 15 : 0;

        return round($ratingPoints + $volumePoints + $availabilityPoints, 1);
    }

    public function compare(array $a, array $b): int
    {
        $ratingA = $a['review_summary']['average'];
        $ratingB = $b['review_summary']['average'];
        if (($ratingA === null) !== ($ratingB === null)) return $ratingA === null ? 1 : -1;
        if ($ratingA !== null && ($diff = $ratingB <=> $ratingA)) return $diff;
        if ($countDiff = ($b['review_summary']['count'] ?? 0) <=> ($a['review_summary']['count'] ?? 0)) return $countDiff;
        return $b['suggestion']['score'] <=> $a['suggestion']['score'];
    }
}
```

#### Strategy Context (`app/Services/ProviderRanking.php`)

```php
class ProviderRanking
{
    public const DEFAULT_STRATEGY = 'balanced';
    private array $strategies = [];

    public function __construct(
        private BookingSlot $slots,
        private ServiceQualificationStatus $qualifications,
        private WeeklyAvailability $availability
    ) {
        $this->registerStrategy(new BalancedRankingStrategy());
        $this->registerStrategy(new TopRatedRankingStrategy());
        $this->registerStrategy(new NearestDistanceRankingStrategy());
    }

    public function resolveStrategy(?string $strategyKey = null): ProviderRankingStrategyInterface
    {
        $key = $strategyKey ?: self::DEFAULT_STRATEGY;
        if (! isset($this->strategies[$key])) {
            throw new InvalidArgumentException("Unsupported provider ranking strategy [{$key}].");
        }
        return $this->strategies[$key];
    }
}
```

### 3.6 Strategy Pattern Architecture Diagram

```mermaid
classDiagram
    class ProviderSuggestionController {
        +index(Request, ProviderRanking) JsonResponse
    }
    class ProviderRanking {
        -array strategies
        +registerStrategy(ProviderRankingStrategyInterface) void
        +resolveStrategy(string key) ProviderRankingStrategyInterface
        +rank(Skill, area, lat, lng, requestedAt, viewerId, strategyKey) Collection
    }
    class ProviderRankingStrategyInterface {
        <<interface>>
        +key() string
        +label() string
        +calculateScore(distanceKm, available, avgRating, reviewCount, rangeKm) float
        +compare(array a, array b) int
    }
    class BalancedRankingStrategy {
        +key() "balanced"
        +calculateScore(...) float
        +compare(a, b) int
    }
    class TopRatedRankingStrategy {
        +key() "top_rated"
        +calculateScore(...) float
        +compare(a, b) int
    }
    class NearestDistanceRankingStrategy {
        +key() "nearest"
        +calculateScore(...) float
        +compare(a, b) int
    }

    ProviderSuggestionController --> ProviderRanking : uses Context
    ProviderRanking o--> ProviderRankingStrategyInterface : delegates to
    BalancedRankingStrategy ..|> ProviderRankingStrategyInterface : implements
    TopRatedRankingStrategy ..|> ProviderRankingStrategyInterface : implements
    NearestDistanceRankingStrategy ..|> ProviderRankingStrategyInterface : implements
```

### 3.7 Benefits and Limitations

- **Benefits:**
  1. **Open/Closed Principle (OCP):** New ranking behaviors (e.g., *Most Completed Jobs* or *Fastest Response Time*) can be added as new classes without modifying existing strategies.
  2. **Single Responsibility Principle (SRP):** Database querying remains in `ProviderRanking`, while scoring math and tie-breaker comparisons live inside small, dedicated strategy classes.
  3. **Runtime Flexibility & Testability:** Customers can switch algorithms on the fly from the React UI, and each strategy can be unit-tested deterministically.
- **Limitations:**
  1. **Increased Class Count:** Introduces an interface and separate class files for each algorithm, which adds minor structural overhead for very small applications.
  2. **Client Awareness of Strategies:** The frontend dropdown and API validation must know the valid strategy keys (`balanced`, `top_rated`, `nearest`) to offer them to users.

---

## 4. Docker Architecture & Implementation

### 4.1 Containerization vs. Traditional Virtualization

Traditional Virtual Machines (VMs) virtualize physical hardware and run a full guest Operating System kernel inside every VM, consuming gigabytes of RAM and taking minutes to boot. **Docker containers** share the host OS kernel while isolating filesystem layers, processes, and network namespaces. As a result, SkillLink's web and database containers start in seconds with minimal overhead and behave identically across developer laptops and deployment servers.

### 4.2 Multi-Container Docker Compose Architecture

```mermaid
flowchart LR
    Browser["Web Browser\nhttp://localhost:8080"] -->|"Port Mapping\n8080 -> 8000"| App["skilllink-app Container\nPHP 8.3 + Apache + React UI"]
    App -->|"skilllink-network\nTCP Port 3306"| DB["skilllink-db Container\nMySQL 8.0"]
    App --> VolApp[("Named Volume:\nskilllink_storage_data\n/var/www/html/storage/app")]
    DB --> VolDB[("Named Volume:\nskilllink_mysql_data\n/var/lib/mysql")]
```

### 4.3 Multi-Stage `Dockerfile` Design

1. **Stage 1 (`frontend-builder` — `node:22-alpine`):** Installs Node dependencies via `npm ci` and runs `npm run build` (Vite 7) to compile React 19 components and Tailwind CSS v4 styles into `public/build`, avoiding Node.js bloat in the final PHP runtime image.
2. **Stage 2 (`app` — `php:8.3-apache`):** Installs required PHP extensions (`pdo_mysql`, `pdo_sqlite`, `mbstring`, `exif`, `pcntl`, `bcmath`, `gd`, `zip`), enables Apache `mod_rewrite` on port `8000`, installs Composer packages with `--optimize-autoloader`, copies compiled frontend assets from Stage 1, and configures `docker/entrypoint.sh` to wait for MySQL readiness, manage `APP_KEY`, run migrations, and seed initial data.

### 4.4 Environment Variables, Port Mapping, and Volume Persistence

- **Port Mapping:** Host port `8080` maps to container port `8000` (`8080:8000`) for HTTP browser access, and host port `33060` maps to MySQL container port `3306` (`33060:3306`) for optional GUI database inspection.
- **Environment Variables:** Configured via `docker-compose.yml` and `.env.example` (`DB_HOST=db`, `DOCKER_DB_DATABASE`, `DOCKER_DB_USERNAME`, `DOCKER_DB_PASSWORD`, `SEED_DEMO_DATA`). `.env` is excluded in both `.gitignore` and `.dockerignore` so secret keys and real credentials are never committed to GitHub.
- **Volume Management:**
  - `skilllink_mysql_data` persists `/var/lib/mysql` so accounts, appointments, messages, and reviews survive container stops, removals, and image rebuilds.
  - `skilllink_storage_data` persists `/var/www/html/storage/app` (uploaded files and `.app_key`).

---

## 5. Implementation & Testing Results

| Test Case | Command / Action Executed | Expected Result | Status |
|---|---|---|---|
| **1. Multi-Stage Image Build** | `docker compose up --build -d` | Builds `skilllink-app:latest` (Node Vite stage + PHP 8.3 Apache stage) and pulls `mysql:8.0` cleanly | **PASSED** |
| **2. Multi-Container Health** | `docker compose ps` | `skilllink-db` reports `healthy`; `skilllink-app` reports `Up` with `0.0.0.0:8080->8000/tcp` | **PASSED** |
| **3. Migrations & Demo Seeding** | `docker compose logs app` | Entrypoint connects to `db:3306`, runs all 26 Laravel migrations, and seeds 18 skills + demo accounts | **PASSED** |
| **4. Browser Accessibility** | HTTP `GET http://localhost:8080` & `/login` | Returns `HTTP 200 OK` with compiled Inertia/React landing and login views | **PASSED** |
| **5. Strategy Pattern Tests** | `docker exec skilllink-app php artisan test --filter=ProviderRanking` | All `ProviderRankingTest` and `ProviderRankingStrategyTest` assertions pass (`balanced`, `top_rated`, `nearest`) | **PASSED** |
| **6. Database Persistence (Volume)** | Stop & recreate containers (`docker compose down` → `docker compose up -d`) | MySQL records stored in `skilllink_mysql_data` remain intact after container recreation | **PASSED** |
| **7. Container Lifecycle CLI** | `docker run`, `ps`, `logs`, `inspect`, `stop`, `start`, `rm` | Standalone container boots cleanly on mapped port, reports logs/metadata, stops, restarts, and removes cleanly | **PASSED** |

# IT 120 Final Project — YouTube Demonstration Script & Checklist

Use this step-by-step guide while recording your group's screen-recorded YouTube presentation so you hit **every single point (Items 1–17)** in **Section VI** and **Section VII** of the rubric (100/100 points).

---

## Part A: System and Software Design Pattern Demonstration (Items 1–7)

### 1. Introduce the System (Purpose & Main Features)
- **Show on screen:** Browser open to `http://localhost:8080` (Landing page → Login as `client@skilllink.test` / `password` → Dashboard).
- **What to say:**
  > "Our project is **SkillLink (FixMe)**, an existing web-based Appointment and Local Service Booking System built with Laravel 12, React 19, and MySQL 8.0 (Option 1). It lets customers in pilot areas like Butuan City discover local service providers, check real-time slot availability, book and manage service appointments, chat with providers, and leave verified reviews."

### 2. Identify the Selected Software Design Pattern
- **What to say:**
  > "Beyond Laravel's MVC structure, we implemented the **Strategy Design Pattern** for our service provider ranking engine."

### 3. Purpose & Reason for Selection
- **What to say:**
  > "The purpose of the Strategy Pattern is to define a family of interchangeable algorithms, encapsulate each one in its own class, and make them swappable at runtime. In an appointment marketplace, different customers prioritize providers differently: some want a balance of proximity and open appointment slots, some want the highest-rated provider, and emergencies require the nearest provider. Instead of hardcoding a rigid `if-else` block inside our service or controller, the Strategy Pattern lets us switch ranking behaviors cleanly."

### 4. Present the Architecture / Diagram of the Strategy Pattern
- **Show on screen:** Open `IT120-FinalProject/IT120_Final_Project_Documentation.pdf` to the **Strategy Pattern Class Diagram**.
- **Point out:**
  - `ProviderSuggestionController` passes the user's chosen `strategy` key to the **Context** (`ProviderRanking`).
  - `ProviderRanking` delegates `calculateScore()` and `compare()` to `ProviderRankingStrategyInterface`.
  - Three **Concrete Strategies** implement that interface: `BalancedRankingStrategy`, `TopRatedRankingStrategy`, and `NearestDistanceRankingStrategy`.

### 5. Show Actual Source Code Implementation
- **Show in VS Code / IDE:**
  1. `app/Services/Ranking/ProviderRankingStrategyInterface.php` — Point out `calculateScore(...)` and `compare(...)`.
  2. `app/Services/Ranking/BalancedRankingStrategy.php`, `TopRatedRankingStrategy.php`, and `NearestDistanceRankingStrategy.php` — Show how each class encapsulates its own scoring math and tie-breaker comparison.
  3. `app/Services/ProviderRanking.php` — Show `$this->registerStrategy(...)`, `resolveStrategy($strategyKey)`, and `$strategy->calculateScore(...)` / `$strategy->compare($a, $b)`.
  4. `resources/js/Components/ProviderRankingStrategyFilter.jsx` — Show the frontend dropdown sending `strategy` to `/provider-suggestions`.

### 6. Demonstrate the Design Pattern Working Live in the Application
- **Show in Browser (`http://localhost:8080`):**
  1. Logged in as `client@skilllink.test` (`password`), click **Plumbing**.
  2. Confirm a job pin in **Butuan City** (e.g., near downtown / J.C. Aquino Ave) and pick a future date + **09:00 AM** time.
  3. Keep **Ranking strategy** on **Balanced (Proximity & Availability)** → Notice **Butuan ReadyFlow Services** ranks **#1** because its 09:00 AM slot is open (+40 availability bonus).
  4. Switch **Ranking strategy** to **Top Rated First** → Notice **Caraga Master Plumbers (5.0 ★, 2 reviews)** immediately moves to **#1**!
  5. Switch **Ranking strategy** to **Nearest Distance First** → Notice **Agusan QuickFix Plumbing (~0.1 km)** immediately moves to **#1**!

### 7. Explain How the Pattern Improves Organization, Flexibility, Reusability, & Maintainability
- **What to say:**
  > "This follows the **Single Responsibility Principle** and **Open/Closed Principle**: each ranking formula lives in its own small, testable class, and we can add a new ranking strategy—such as 'Most Completed Jobs'—by creating one new class implementing `ProviderRankingStrategyInterface` without modifying existing strategies."

---

## Part B: Docker Implementation Demonstration (Items 8–17)

### 8. Explain Containerization & Why Docker Is Used
- **What to say:**
  > "Unlike traditional virtual machines that bundle an entire guest OS kernel per VM, Docker containers share the host OS kernel while isolating the application runtime, PHP extensions, Node build tools, Apache server, and MySQL database. That eliminates 'works on my machine' issues across Windows, macOS, and Linux."

### 9. Present and Explain the `Dockerfile`
- **Show in IDE:** `Dockerfile`
  - **Stage 1 (`node:22-alpine`):** Installs npm packages and compiles React/Tailwind assets via `npm run build`.
  - **Stage 2 (`php:8.3-apache`):** Installs PHP extensions (`pdo_mysql`, `gd`, `zip`, `mbstring`, `bcmath`), configures Apache on port `8000`, runs `composer install`, copies compiled frontend assets from Stage 1, and configures `docker/entrypoint.sh` to run migrations and seeding automatically.

### 10. Demonstrate Building the Docker Image & Listing Images
- **Run in terminal:**
  ```powershell
  docker --version
  docker compose version
  docker build -t skilllink-app .
  docker images
  ```

### 11 & 12. Run Multi-Container Application with Docker Compose & Show Running Containers
- **Run in terminal:**
  ```powershell
  docker compose up --build -d
  docker compose ps
  docker ps
  ```
- **Point out:** Two containers are running together on `skilllink-network`: `skilllink-app` (PHP/Apache web app) and `skilllink-db` (MySQL 8.0 database).

### 13 & 16. Demonstrate Port Mapping, Browser Access, and App ↔ Database Communication
- **Point out in `docker ps`:** `0.0.0.0:8080->8000/tcp` maps host port `8080` to container port `8000`.
- **Show in Browser (`http://localhost:8080`):**
  1. Click **Request Booking** on **Butuan ReadyFlow Services**, select an available morning slot, enter *"Leaking kitchen sink pipe"*, and confirm the booking!
  2. Show the booking saved under **My Bookings** — proving live communication between `skilllink-app` and `skilllink-db` over the Docker Compose bridge network!
  3. Optionally verify directly inside MySQL via CLI:
     ```powershell
     docker exec skilllink-db mysql -uskilllink_user -pskilllink_local_pwd skilllink -e "SELECT id, service_type, status, scheduled_at FROM bookings ORDER BY id DESC LIMIT 3;"
     ```

### 14. Demonstrate Volume Management & Data Persistence
- **Run in terminal:**
  ```powershell
  docker volume ls
  docker compose down
  docker compose up -d
  ```
- **Show in Browser:** Refresh `http://localhost:8080` → Log back in (or refresh My Bookings) and show that the booking you just created is **still saved** because `skilllink_mysql_data` persists `/var/lib/mysql` outside the container lifecycle!

### 15. Show Container Lifecycle Operations (`run`, `logs`, `inspect`, `stop`, `start`, `rm`)
- **Run in terminal:**
  ```powershell
  # View Compose logs & inspect container
  docker compose logs --tail=25 app
  docker inspect skilllink-app

  # Full lifecycle on a standalone container instance
  docker run -d --name skilllink-demo -p 8081:8000 skilllink-app
  docker ps
  docker logs skilllink-demo
  docker stop skilllink-demo
  docker ps -a
  docker start skilllink-demo
  docker stop skilllink-demo
  docker rm skilllink-demo
  ```

### 17. Explain Advantages & Limitations of Docker Deployment
- **Advantages:** Consistent PHP/Node/MySQL environment across all teammates, one-command multi-service startup (`docker compose up -d`), isolated dependencies, and easy CI/CD & cloud deployment.
- **Limitations:** Initial image build downloads base layers and packages; stateful services like MySQL require careful volume backup strategies; Docker Desktop on Windows/macOS runs inside a lightweight Linux VM (WSL2), which uses additional RAM compared to native Linux hosts.

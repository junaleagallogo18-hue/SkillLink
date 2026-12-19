#!/usr/bin/env bash
set -e

cd /var/www/html

# Ensure .env exists inside the container (populated from .env.example if none mounted)
if [ ! -f .env ]; then
    cp .env.example .env
fi

# Ensure writable storage and cache directories
mkdir -p storage/framework/cache/data \
         storage/framework/sessions \
         storage/framework/views \
         storage/logs \
         storage/app/private \
         storage/app/public \
         bootstrap/cache

# If APP_KEY env var was passed as empty string, unset it so Laravel reads .env
if [ -z "${APP_KEY:-}" ]; then
    unset APP_KEY
fi

# Persist generated APP_KEY inside the storage volume so sessions survive container rebuilds
KEY_FILE="storage/app/.app_key"
CURRENT_KEY="${APP_KEY:-$(grep -E '^APP_KEY=' .env | cut -d '=' -f2-)}"
if [ -z "$CURRENT_KEY" ]; then
    if [ -s "$KEY_FILE" ]; then
        SAVED_KEY="$(cat "$KEY_FILE")"
        sed -i "s|^APP_KEY=.*|APP_KEY=${SAVED_KEY}|" .env
        echo "[entrypoint] Restored persistent APP_KEY from volume."
    else
        echo "[entrypoint] Generating new Laravel APP_KEY..."
        php artisan key:generate --force --ansi
        grep -E '^APP_KEY=' .env | cut -d '=' -f2- > "$KEY_FILE"
    fi
fi

# Determine active DB connection (defaults to sqlite for standalone `docker run`, mysql in Docker Compose)
ACTIVE_DB="${DB_CONNECTION:-sqlite}"

if [ "$ACTIVE_DB" = "mysql" ]; then
    echo "[entrypoint] Waiting for MySQL at ${DB_HOST:-db}:${DB_PORT:-3306}..."
    MAX_TRIES=30
    COUNT=0
    until php -r "
        try {
            new PDO(
                'mysql:host=' . (getenv('DB_HOST') ?: 'db') . ';port=' . (getenv('DB_PORT') ?: '3306') . ';dbname=' . (getenv('DB_DATABASE') ?: 'skilllink'),
                getenv('DB_USERNAME') ?: 'skilllink_user',
                getenv('DB_PASSWORD') ?: ''
            );
            exit(0);
        } catch (Throwable \$e) {
            exit(1);
        }
    "; do
        COUNT=$((COUNT + 1))
        if [ "$COUNT" -ge "$MAX_TRIES" ]; then
            echo "[entrypoint] ERROR: Could not connect to MySQL after ${MAX_TRIES} attempts."
            exit 1
        fi
        echo "[entrypoint] MySQL not ready yet (attempt ${COUNT}/${MAX_TRIES}), retrying in 2s..."
        sleep 2
    done
    echo "[entrypoint] MySQL connection established!"
else
    mkdir -p database
    touch database/database.sqlite
    chown -R www-data:www-data database
fi

echo "[entrypoint] Running database migrations..."
php artisan migrate --force --ansi

if [ "${SEED_DEMO_DATA:-true}" = "true" ]; then
    echo "[entrypoint] Seeding service catalog and demo accounts..."
    php artisan db:seed --class="Database\\Seeders\\DockerDemoSeeder" --force --ansi
fi

php artisan storage:link --ansi 2>/dev/null || true

chown -R www-data:www-data storage bootstrap/cache .env

echo "[entrypoint] SkillLink container ready on port 8000!"
exec "$@"

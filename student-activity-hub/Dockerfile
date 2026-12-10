# Dockerfile untuk Deployment Student Activity Hub (SAH) di Railway
FROM php:8.2-cli-alpine

RUN apk add --no-cache postgresql-dev \
    && docker-php-ext-install pdo_pgsql pgsql

WORKDIR /var/www/html
COPY . /var/www/html

# Pastikan tidak ada .env lokal yang terbawa ke container image
RUN rm -f .env .env.local

ENV PORT=8000
EXPOSE 8000

CMD ["sh", "-c", "php -S 0.0.0.0:${PORT:-8000} router.php"]

FROM node:24-bookworm-slim AS editor
WORKDIR /opt/portfolio
COPY . .
RUN mkdir -p /data /published/api/data && chown -R node:node /data /published
USER node
ENV CMS_DATA=/data CMS_PUBLIC=/published PORT=4173 BIND=0.0.0.0
EXPOSE 4173
CMD ["node", "cms/server.mjs"]

FROM php:8.4-apache AS web
RUN if ! php -r 'exit(extension_loaded("mbstring") ? 0 : 1);'; then \
      apt-get update && apt-get install -y --no-install-recommends libonig-dev \
      && docker-php-ext-install mbstring && rm -rf /var/lib/apt/lists/*; \
    fi
RUN a2enmod rewrite headers \
 && printf '%s\n' '<Directory /var/www/html>' '  Options +FollowSymLinks -Indexes -MultiViews' '  AllowOverride All' '  Require all granted' '</Directory>' \
      '<Directory /var/www/html/api/data>' '  Require all denied' '</Directory>' \
      'Header always set X-Content-Type-Options "nosniff"' \
      '<FilesMatch "\.tmp$">' '  Require all denied' '</FilesMatch>' \
      > /etc/apache2/conf-enabled/portfolio.conf \
 && php -r 'exit(extension_loaded("mbstring") ? 0 : 1);'

FROM ghcr.io/nginx/nginx-unprivileged:1.30.9-alpine@sha256:b21a4fb0c5ab736b3f6f6f268d1b99880a1e5b3d45bab58791280ec317aaa25d

USER root

RUN apk upgrade --no-cache

COPY index.html app.js style.css /var/www/cloudguard/
COPY nginx-docker.conf /etc/nginx/conf.d/default.conf

USER nginx

EXPOSE 8080
FROM nginxinc/nginx-unprivileged:stable-alpine

COPY index.html app.js style.css /var/www/cloudguard/
COPY nginx-docker.conf /etc/nginx/conf.d/default.conf

USER nginx
EXPOSE 8080

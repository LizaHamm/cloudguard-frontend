FROM nginx:stable-alpine

COPY index.html app.js style.css /var/www/cloudguard/
COPY nginx-docker.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080

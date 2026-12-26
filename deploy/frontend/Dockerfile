# Static portals (website, login, academy, trainer, admin, institution, CTF). Build context: repository root.
# Only public page files are copied: no tests, scripts, docs, backups, backend or lab sources.
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY deploy/frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY *.html *.js *.css /usr/share/nginx/html/
COPY robots.txt sitemap.xml /usr/share/nginx/html/
COPY assets /usr/share/nginx/html/assets
COPY ["mascot video", "/usr/share/nginx/html/mascot video"]
USER root
RUN rm -f /usr/share/nginx/html/assets/courses/test-checkout-demo.jpg && chown -R root:root /usr/share/nginx/html && chmod -R a+rX,go-w /usr/share/nginx/html
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1

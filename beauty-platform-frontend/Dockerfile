FROM nginx:1.30.9-alpine@sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce
RUN apk upgrade --no-cache
COPY nginx.conf /etc/nginx/nginx.conf
# The public React build is produced by npm run build:nginx outside Docker.
COPY build-nginx/ /srv/site/
RUN test -s /srv/site/index.html && grep -q 'https://api.orayabeauty.in/api' /srv/site/static/js/main.*.js \
    && find /srv/site/static -type f \( -name '*.js' -o -name '*.css' \) -exec gzip -9 -k '{}' ';'
USER nginx
RUN nginx -t
EXPOSE 8080
STOPSIGNAL SIGQUIT
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
ENTRYPOINT ["nginx"]
CMD ["-g", "daemon off;"]

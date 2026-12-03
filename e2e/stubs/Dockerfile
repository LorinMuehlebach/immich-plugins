FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY stub-good /usr/share/nginx/html/stub-good
COPY stub-throws /usr/share/nginx/html/stub-throws
COPY stub-service /usr/share/nginx/html/stub-service
COPY stub-late /usr/share/nginx/html/stub-late
# The loader's LANDING=page test (handed to the loader through the landing volume).
COPY landing /landing

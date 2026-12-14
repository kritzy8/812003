FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3-pil \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -c "from PIL import features; assert features.check('webp')" \
    && mkdir /data && chown node:node /data
WORKDIR /opt/fs2
COPY fs2-cms/ fs2-cms/
COPY frozenserver2/ frozenserver2/
COPY webapp/transit/ webapp/transit/
USER node
ENV CMS_DATA=/data BIND=0.0.0.0 PYTHONDONTWRITEBYTECODE=1
RUN node --check fs2-cms/server.mjs \
    && python3 fs2-cms/imgconv.py frozenserver2/img/dept/fed.png /tmp/check.webp 128 82 \
    && python3 fs2-cms/maptiles.py /tmp/check.webp /tmp/check-tiles 0 \
    && test -s /tmp/check-tiles/0/0_0.webp \
    && rm -r /tmp/check.webp /tmp/check-tiles
EXPOSE 4174 8081
CMD ["node","fs2-cms/server.mjs"]

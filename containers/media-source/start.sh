#!/bin/sh
set -eu
mkdir -p /data/cache /data/config /data/database/tgauth
if [ ! -f /data/config.toml ]; then
    secret=$(tr -dc 'a-f0-9' </dev/urandom | head -c 48)
    sed "s/__ADMIN_PASSWORD__/$secret/g" /etc/media-source.template >/data/config.toml
    chmod 600 /data/config.toml
fi
exec /usr/local/bin/media-source

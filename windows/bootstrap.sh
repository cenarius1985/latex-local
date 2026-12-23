#!/bin/bash
# Ejecutado exclusivamente dentro de la distribución privada, con cwd en la carpeta elegida.
set -euo pipefail
base=$PWD
here=$(dirname "$(realpath "$0")")
phase=$1
test -f "$base/.latex-local-wsl" && test -d "$base/projects" && test -d "$base/data" || exit 2
if [[ $phase == configure ]]; then
    cat >/etc/wsl.conf <<'CONF'
[boot]
systemd=true
[automount]
options="uid=1000,gid=1000,umask=022"
[interop]
appendWindowsPath=false
CONF
    exit 0
fi
[[ $phase == install || $phase == open ]] || exit 3
exec 9>/run/latex-setup.lock
flock -n 9 || exit 4
export DEBIAN_FRONTEND=noninteractive
export DOCKER_HOST=unix:///run/kiri/docker.sock
export PATH=/usr/libexec/kiri/bin:$PATH
if [[ $phase == install ]]; then
    echo '@@ packages'
    apt-get -o Acquire::Retries=3 update
    apt-get -o Acquire::Retries=3 install -y python3 ca-certificates iptables iproute2 procps "$here/kiri.deb"
    apt-get clean
    systemctl enable kiri
fi
echo '@@ kiri'
systemctl start kiri
for i in {1..90}; do
    if docker info >/dev/null 2>&1; then break; fi
    sleep 1
done
docker info >/dev/null
docker compose version
app=/opt/latex-local
if [[ $phase == install ]]; then
    echo '@@ data'
    mkdir -p "$app"
    python3 -m zipfile -e "$here/payload.zip" "$app"
    cd "$app"
    for dir in projects data; do
        if [[ ! -e $dir && ! -L $dir ]]; then ln -s "$base/$dir" "$dir"; fi
    done
    python3 configure.py
    case "$2" in
        es|en) printf '%s\n' "$2" > /etc/latex-local-language ;;
        *) exit 5 ;;
    esac
fi
cd "$app"
# El valor de Windows tiene precedencia en Compose sin reescribir el .env.
if [[ -f /etc/latex-local-language ]]; then
    read -r LATEX_LANGUAGE < /etc/latex-local-language
    [[ $LATEX_LANGUAGE == es || $LATEX_LANGUAGE == en ]] || exit 5
    export LATEX_LANGUAGE
fi
for dir in projects data; do
    test "$dir" -ef "$base/$dir"
    setpriv --reuid=1000 --regid=1000 --clear-groups test -w "$dir"
done
if [[ $phase == install ]]; then
    python3 -u coordinador.py 1 --si
    # Solo el daemon privado. Los volúmenes y las imágenes activas se conservan.
    docker image prune --force >/dev/null 2>&1 || true
    docker builder prune --force >/dev/null 2>&1 || true
else
    echo '@@ services'
    docker compose up -d --no-build --pull never
    python3 -c 'import coordinador as c; raise SystemExit(not c.esperar_web())'
fi

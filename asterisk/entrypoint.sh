#!/bin/sh
# Render pjsip.conf from the template using values from .env, then start Asterisk.
set -e

if [ -z "${SIP_PASSWORD}" ]; then
  echo "entrypoint: SIP_PASSWORD is empty. Set it in .env (see .env.example)." >&2
  exit 1
fi

# Escape for Asterisk config (";" starts a comment), then for sed.
pw=$(printf '%s' "${SIP_PASSWORD}" | sed -e 's/;/\\;/g' -e 's/[\/&\\]/\\&/g')

if [ -n "${HOST_LAN_IP}" ]; then
  sed -e "s/__SIP_PASSWORD__/${pw}/g" -e "s/__HOST_LAN_IP__/${HOST_LAN_IP}/g" \
    /etc/asterisk-templates/pjsip.conf > /etc/asterisk/pjsip.conf
else
  echo "entrypoint: HOST_LAN_IP is empty; SIP/RTP will advertise the container IP." >&2
  sed -e "s/__SIP_PASSWORD__/${pw}/g" -e "/__HOST_LAN_IP__/d" \
    /etc/asterisk-templates/pjsip.conf > /etc/asterisk/pjsip.conf
fi

exec asterisk -f

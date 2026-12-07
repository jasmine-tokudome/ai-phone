#!/bin/sh
# Render pjsip.conf from the template using SIP_PASSWORD, then start Asterisk.
set -e
sed "s/__SIP_PASSWORD__/${SIP_PASSWORD:-changeme}/g" \
  /etc/asterisk-templates/pjsip.conf > /etc/asterisk/pjsip.conf
exec asterisk -f

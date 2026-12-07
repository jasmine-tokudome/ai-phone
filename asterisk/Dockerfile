# Asterisk 20 from Ubuntu 24.04 (amd64 and arm64 / Apple Silicon).
# Pinned distro package instead of a third-party "latest" image, so the
# module set (incl. app_audiosocket) is known and reproducible.
FROM ubuntu:24.04
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends asterisk \
 && rm -rf /var/lib/apt/lists/*
EXPOSE 5060/udp 10000-10099/udp

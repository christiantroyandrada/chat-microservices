# Builder stage: use a Debian-slim Node image for predictable toolchain
FROM gcr.io/distroless/nodejs22-debian13:nonroot@sha256:985b7a195968208e02e7af9713e0941b395b71a0cc861f218991076a73a28533 AS runtime

FROM node:22-trixie-slim@sha256:8aab0e10f343ab58893adc2250a47ec2bd1d3bf0d255e2d971a3045abbaea4e1 AS builder

# OCI Image Labels for traceability and security compliance
LABEL org.opencontainers.image.title="Notification Service" \
      org.opencontainers.image.description="Email and push notification microservice" \
      org.opencontainers.image.vendor="Chat App" \
      org.opencontainers.image.source="https://github.com/christiantroyandrada/chat-microservices" \
      org.opencontainers.image.documentation="https://github.com/christiantroyandrada/chat-microservices/blob/main/README.md" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.base.name="gcr.io/distroless/nodejs22-debian13:nonroot"

WORKDIR /usr/src/app

# Copy package files and install all dependencies (including devDeps needed for build)
COPY package*.json ./
# Update OS packages in the build stage to reduce known vulnerabilities
# DSA-6682-1. Remove this overlay when the pinned Distroless runtime includes the fix.
COPY --from=runtime /var/lib/dpkg/status.d/libssl3t64 /tmp/runtime-libssl-status
RUN apt-get update \
	&& apt-get upgrade -y \
	&& mkdir -p /runtime-security/var/lib/dpkg/status.d \
	&& if dpkg --compare-versions "$(sed -n 's/^Version: //p' /tmp/runtime-libssl-status)" lt '3.5.10-1~deb13u1'; then \
		(cd /tmp \
			&& apt-get download libssl3t64 \
			&& dpkg --compare-versions "$(dpkg-deb -f libssl3t64_*.deb Version)" ge '3.5.10-1~deb13u1' \
			&& dpkg-deb -x libssl3t64_*.deb /runtime-security \
			&& dpkg-deb -e libssl3t64_*.deb libssl-control \
			&& cp libssl-control/control /runtime-security/var/lib/dpkg/status.d/libssl3t64 \
			&& cp libssl-control/md5sums /runtime-security/var/lib/dpkg/status.d/libssl3t64.md5sums); \
	fi \
	&& rm -rf /var/lib/apt/lists/* \
	&& npm ci

# Copy source and build
COPY . .
RUN npm run build

# Remove devDependencies to keep final image small
RUN npm prune --production

# Final stage: use latest pinned distroless Node runtime (nonroot)
FROM runtime
COPY --from=builder /runtime-security/ /

WORKDIR /usr/src/app

# Copy built app and production node_modules from the builder
COPY --from=builder /usr/src/app/build ./build
COPY --from=builder /usr/src/app/node_modules ./node_modules
COPY --from=builder /usr/src/app/package*.json ./
# Ensure template files are available in the runtime image at the same
# relative location the app expects (build/src/templates)
COPY --from=builder /usr/src/app/src/templates ./build/src/templates

EXPOSE 8083

# Distroless images set the node binary as the ENTRYPOINT. Provide the script
# path only so the binary receives the correct arg list (no duplicated 'node').
CMD ["build/src/server.js"]

# Changelog

## Unreleased

- Apply Debian’s OpenSSL security fix to the production image.

- Verify complete image digests and the migration policy before fetching production deployment secrets.
- Pass only SonarCloud secrets to the backend test workflows.
- Limit registry writes to image publishing and security report writes to the Trivy audit.
- Verify the VPS host key before sending backend deployment credentials.
- Require JSON for sign-in and registration before issuing a session cookie.
- CI scans Git history and checked-out files for secrets before builds. It stops if Gitleaks finds a secret or cannot finish reading Git history.
- Require the SonarCloud quality gate on pull requests and main. Feature-branch pushes still run the backend tests and collect coverage.

## 0.1.0 (2026-11-30)

- Replaced Socket.IO with the Go WebSocket relay for live chat.
- Added cursor-based message history and limited read receipts to messages the client has displayed.
- Bound Signal key operations to the signed-in account.
- Made PostgreSQL permission updates atomic and restricted database dumps to the backup owner.
- Matched notification emails to Secret's light and dark themes.

[Deployed backend commit](https://github.com/christiantroyandrada/chat-microservices/commit/880dc447ea6339e6367d536e5d5f9c3e7a20fad8)

## Before 0.1.0

Milestones use Git author dates. Several early commits have a later committer date.

- **2026-10.** Made message sends safe to retry without creating duplicates. Saved outgoing events and notification retries in the database. [Message delivery](https://github.com/christiantroyandrada/chat-microservices/commit/e49716ae7bfafa6ab7b090c54627b91a23080454) · [Notification retries](https://github.com/christiantroyandrada/chat-microservices/commit/4fe078b352c583c96c9c40ad2add8a9eebb1ef0b)
- **2026-08 to 2026-09.** Published stable OpenAPI contracts and made deployments promote health-checked images identified by digest. [API contracts](https://github.com/christiantroyandrada/chat-microservices/commit/cc47befa775a360fbcf9e71f81dc0c93c9116d6f) · [Health checks](https://github.com/christiantroyandrada/chat-microservices/commit/8278506b293d92b4c701b759306ed8882e24ea6a) · [Image digests](https://github.com/christiantroyandrada/chat-microservices/commit/c0796f577e5ac3019ff49f66c51c0d8bed4a0c21)
- **2026-03 to 2026-05.** Added service metrics and dashboards, then restricted each service's database access to its own tables. [Monitoring dashboards](https://github.com/christiantroyandrada/chat-microservices/commit/dcb3806b1673997006aee4487b49c5e062b4eb47) · [Database permissions](https://github.com/christiantroyandrada/chat-microservices/commit/5b0ed3075329012f7959f2657d52968590bbee12)
- **2025-11.** Automated VPS deployment, secret retrieval, and HTTPS certificate renewal. [VPS deployment](https://github.com/christiantroyandrada/chat-microservices/commit/d8562b9d23b7232aa858f039d6d36054cb1284b6) · [HTTPS automation](https://github.com/christiantroyandrada/chat-microservices/commit/a0fee538b05bfb366f509afc69ec019b65689adb)
- **2025-11.** Moved to PostgreSQL and added Signal key management for encrypted messaging. [PostgreSQL migration](https://github.com/christiantroyandrada/chat-microservices/commit/2931f34f55888bc56eeaa5ed8b12d743b25922aa) · [Signal keys](https://github.com/christiantroyandrada/chat-microservices/commit/3e625d5145ea5dc67e440f847b41d6f93e4b7837)
- **2025-10.** Added chat and notifications, with RabbitMQ for background events and Socket.IO for live updates. [Chat and notification services](https://github.com/christiantroyandrada/chat-microservices/commit/f8edf2b9b3621a379731b511787a9ceb159eab8b)
- **2024-01-05.** Started with a Dockerized user service and MongoDB-backed authentication. Git records March 15, 2026 as its commit date. [Initial user service](https://github.com/christiantroyandrada/chat-microservices/commit/8cf29bda7df5e4582cfd7ecf9b76236eda51061e)

# Changelog

## 0.1.0 (2026-11-30)

- Replaced Socket.IO with the Go WebSocket relay for live chat.
- Added cursor-based message history and limited read receipts to messages the client has displayed.
- Bound Signal key operations to the signed-in account.
- Made PostgreSQL permission updates atomic and restricted database dumps to the backup owner.
- Matched notification emails to Secret's light and dark themes.

[Deployed backend commit](https://github.com/christiantroyandrada/chat-microservices/commit/880dc447ea6339e6367d536e5d5f9c3e7a20fad8)

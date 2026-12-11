# Security Specification & Red-Team Audit Plan

## 1. Data Invariants
1. **PII Isolation**: User email is strictly isolated in `/users/{userId}/private/info`, readable and writable only by `request.auth.uid == userId`. Public `/users/{userId}` and `/usernames/{username}` never store email or phone numbers.
2. **Identity Integrity**: Every user-owned document (`UserProfile`, `ChatMessage`, `StatusStory`, `Community`, `MessageReaction`, `StatusView`) must bind its author/owner field (`uid`, `senderId`, `authorId`, `ownerId`, `userId`, `viewerId`) to `request.auth.uid` on creation and preserve it immutably on update.
3. **Username Uniqueness**: `/usernames/{username}` enforces `username == path` (`^[a-z0-9_]{3,24}$`) and prevents overwriting another user's claimed username (`allow create` checks `!exists` by definition of create, `allow update` requires `existing().uid == request.auth.uid`). `allow list` is disabled (`false`) to prevent directory scraping.
4. **Chat Membership Isolation**: Only participants listed in `/chats/{chatId}` (`request.auth.uid in resource.data.participantIds`) and verified via `/chats/{chatId}/members/{request.auth.uid}` can read messages, send messages, or react. Direct chats are bounded to 2 participants; group chats are bounded to 50 participants.
5. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps on create/update are enforced against `request.time`.
6. **Path Hardening & Size Bounds**: Every path ID uses `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars), and every string/array field enforces explicit size bounds to prevent denial-of-wallet payloads.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Profile Read**: Read `/users/userA/private/info` without auth -> `PERMISSION_DENIED`.
2. **Cross-User PII Read**: Authenticated as `userB`, read `/users/userA/private/info` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on Profile**: Create `/users/userA` with extra field `isAdmin: true` -> `PERMISSION_DENIED` (`hasOnly` rejection).
4. **Username Hijack**: Authenticated as `userB`, update `/usernames/userA_handle` -> `PERMISSION_DENIED`.
5. **Username Directory Scraping**: `list` query on `/usernames` -> `PERMISSION_DENIED`.
6. **Spoofed Message Sender**: In `/chats/chat1/messages/m1`, set `senderId: "victimUid"` while signed in as `attackerUid` -> `PERMISSION_DENIED`.
7. **Unauthorized Chat Eavesdrop**: `get` or `list` `/chats/chat1/messages` when `attackerUid` is NOT a member -> `PERMISSION_DENIED`.
8. **1MB Payload Poisoning**: Set `bio` to 100,000 chars or `id` to 500 chars -> `PERMISSION_DENIED`.
9. **Fake Timestamp Injection**: Set `createdAt` to past/future client timestamp instead of `request.time` -> `PERMISSION_DENIED`.
10. **Immutable Creator Tampering**: Update `/chats/chat1` to change `createdBy` or `type` -> `PERMISSION_DENIED`.
11. **Non-Admin Group Edit**: Non-admin member tries to rename group or alter `participantIds` -> `PERMISSION_DENIED`.
12. **Blanket Status List Bypass**: Query `/statuses` without matching `visibility == 'public' || authorId == request.auth.uid` -> `PERMISSION_DENIED`.

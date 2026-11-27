# Security Specification — EduCam & SmartBoard (`submissions`)

## 1. Data Invariants
1. **No Login Classroom Constraint**: Students submit work via QR code (`/upload?room=XXXXXX`) without registering accounts, and teachers display/clean up submissions on the classroom board (`/`).
2. **Strict Schema Enforcement**: Every document in `/submissions/{submissionId}` must contain exact keys `['roomId', 'groupName', 'members', 'imageUrl', 'storagePath', 'createdAtMs', 'createdAt']`. No shadow or arbitrary keys are permitted.
3. **Room Code Format**: `roomId` must be a string between 4 and 12 characters matching `^[A-Z0-9]+$`.
4. **Payload Size & Type Bounds**:
   - `groupName`: non-empty string, `size() >= 1 && size() <= 80`.
   - `members`: string, `size() <= 300`.
   - `imageUrl`: string (HTTPS URL or compressed JPEG Data URI), `size() >= 10 && size() <= 950000`.
   - `storagePath`: string, `size() <= 300`.
   - `createdAtMs`: integer/number (`is int || is float`), positive value.
   - `createdAt`: must equal `request.time` (server timestamp) on creation.
5. **Immutability**: Once a student submits an image, `update` is strictly forbidden (`allow update: if false;`) to prevent tampering with other groups' submissions. Only `create`, `get`, `list`, and `delete` (for 24h auto-cleanup and teacher room reset) are allowed.

## 2. The "Dirty Dozen" Payloads
1. **Shadow Field Injection**: Adding `{"isAdmin": true}` to a submission create payload.
2. **Invalid Document ID**: Creating a document with a 200-character or special-character ID.
3. **Empty Group Name**: `groupName: ""` (violates `size() >= 1`).
4. **Oversized Group Name**: `groupName` exceeding 80 characters.
5. **Malformed Room ID**: `roomId: "room-123!@#"` (violates `^[A-Z0-9]+$`).
6. **Spoofed Client Timestamp**: `createdAt` not matching `request.time`.
7. **Oversized Image Payload**: `imageUrl` exceeding 950,000 characters.
8. **Wrong Type for Members**: `members: ["Alice", "Bob"]` instead of `string`.
9. **Missing Required Key**: Omitting `storagePath` or `createdAtMs`.
10. **Unauthorized In-Place Mutation**: Attempting to `update` an existing submission's `imageUrl` or `groupName`.
11. **Arbitrary Collection Write**: Writing to `/users/123` or `/rooms/123` (blocked by default-deny catch-all).
12. **Negative Timestamp Milliseconds**: `createdAtMs: -500`.

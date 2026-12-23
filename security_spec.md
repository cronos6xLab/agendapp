# Security Specification — Multi-Tenant SaaS (Firestore Rules TDD)

## 1. Data Invariants
1. **Strict Tenant Ownership (Master Gate)**: Every administrative read/write under `/tenants/{tenantId}/...` requires `get(/databases/$(database)/documents/tenants/$(tenantId)).data.ownerId == request.auth.uid` with a verified email (`request.auth.token.email_verified == true`).
2. **Zero PII Exposure on Public Collections**: Public visitors may read `/tenants/{tenantId}` (business profile without Stripe IDs or owner email), `/servicios`, `/especialistas`, `/excepciones`, and `/slots` (contains only date/time/specialist/duration). Public visitors CANNOT `get` or `list` `/clientes`, `/reservas`, `/historial`, or `/billing`.
3. **Passwordless Access Code Isolation**: Public client login uses exact `get` on `/tenants/{tenantId}/accesoPublico/{codigoAcceso}` (which holds only masked contact fields and NO internal notes). `allow list` on `accesoPublico` is strictly restricted to the tenant owner (`isTenantOwner`), preventing scraping of access codes.
4. **Immutable Ownership & Timestamps**: `ownerId`, `slug`, `createdAt`, `codigo_acceso`, and `codigo_cita` cannot be mutated after creation. `createdAt == request.time` on create and `updatedAt == request.time` on update.
5. **Ownership-Checked Client Reschedule/Cancel**: Updating a reservation from the public portal only permits changing `fecha`, `hora`, `estado` (`reagendada` or `cancelada`) when `incoming().codigo_acceso == existing().codigo_acceso` and the reservation is not already in a terminal state (`completada`, `finalizada_auto`, `cancelada`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Read**: User B attempts `get` / `list` on `/tenants/studio-a/clientes` or `/tenants/studio-a/billing/current` -> `PERMISSION_DENIED`.
2. **Owner Spoofing on Tenant Create**: User A tries creating `/tenants/fake-studio` with `ownerId: "user-b-uid"` -> `PERMISSION_DENIED`.
3. **Ghost / Shadow Field Injection**: User A creates or updates `/tenants/studio-a` with extra undocumented field `isAdmin: true` -> `PERMISSION_DENIED` (`hasOnly` rejects).
4. **Unverified Email Write**: Authenticated user with `email_verified: false` tries creating a tenant or service -> `PERMISSION_DENIED`.
5. **Public Scraping of Access Codes**: Unauthenticated visitor executes `list` on `/tenants/studio-a/accesoPublico` -> `PERMISSION_DENIED`.
6. **Public PII Dump**: Unauthenticated visitor executes `get` or `list` on `/tenants/studio-a/clientes/VB-K7M9-P2` or `/tenants/studio-a/reservas` -> `PERMISSION_DENIED`.
7. **Unauthorized Cancel of Another Client's Booking**: Visitor attempts to cancel `C-4829` while passing mismatched `codigo_acceso` -> `PERMISSION_DENIED`.
8. **Terminal State Tampering**: Visitor attempts to modify a reservation whose `estado` is already `'completada'` or `'cancelada'` -> `PERMISSION_DENIED`.
9. **ID Poisoning**: Attacker writes to `/tenants/studio-a/servicios/../../evil` or a 300-char ID -> `PERMISSION_DENIED` (`isValidId` rejects).
10. **Value / Size Poisoning**: Attacker submits a 10KB string into `nombre_negocio` or `notas` -> `PERMISSION_DENIED` (`.size()` cap rejects).
11. **Array Overflow on Especialista**: Attacker sends `dias_laborales` with 20 elements or non-integer values -> `PERMISSION_DENIED` (`.size() <= 7` + type check rejects).
12. **Client-Forged Timestamp**: Attacker creates `/tenants/studio-a` with a backdated `createdAt` instead of `serverTimestamp()` -> `PERMISSION_DENIED` (`createdAt == request.time` rejects).

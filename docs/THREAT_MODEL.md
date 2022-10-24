# Threat Model — RentLedger Lite

1. **Backdated Receipt Tampering / Deletion**: Mitigated by PostgreSQL `trg_immutable_rent_receipts` (`ERRCODE 55000`).
2. **Double-Charge / Network Retry Duplication**: Mitigated by `idempotency_ledger` SHA-256 request hashing (`HTTP 422` on payload mismatch).
3. **Asymmetric Landlord vs Tenant Ledger Manipulation**: Mitigated by shared canonical Java 11 SHA-256 `statementDigestHex`.
4. **Prototype Pollution & Payload Exhaustion**: Mitigated by recursive `__proto__`/`constructor` key inspection and `16KB` body ceiling.

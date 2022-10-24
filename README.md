# RentLedger Lite (Month 10 · Oct 2022)

**Domain**: Property & Tenancy Management (Kigali, Rwanda)  
**Polyglot Stack**: OpenJDK 11 (`javac -Werror`) + PostgreSQL 16 (`PL/pgSQL`) + TypeScript + React 18

## Societal Problem
Informal residential and commercial rent agreements rely on handwritten paper receipts and fragmented mobile-money SMS threads, leading to disputes over partial payments, arrears carry-overs, and security deposits.

## Architecture & Key Invariants
| Invariant | Enforcement Layer |
|---|---|
| **Oldest-First FIFO Arrears Waterfall** | Compiled **Java 11 (`RentStatementEngine.java`)** `long` integer allocator applies partial payments against chronological oldest unpaid months first |
| **Identical Tenant / Landlord Statements** | Canonical **SHA-256** digest computed over lease obligations, effective receipts, and deposit escrow |
| **Append-Only Receipt & Deposit History** | PostgreSQL `BEFORE UPDATE OR DELETE` trigger `forbid_rent_ledger_mutation()` (`ERRCODE = '55000'`) |
| **Zero-Dependency PDF-1.4 Export** | `RentStatementEngine --pdf` emits raw PDF-1.4 bytecode with exact `xref` offsets |
| **Idempotent Writes** | `Idempotency-Key` SHA-256 request ledger (`200` replay, `422` payload mismatch) |

## Commands
```bash
npm run build      # Compiles Java 11 bytecode + bundles React client
npm run typecheck  # Strict TypeScript verification
npm test           # Runs Java 11 assertion suite + Vitest adversarial & trigger tests
npm start          # Serves on 0.0.0.0:4010
```

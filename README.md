# RentLedger Lite (Month 10 · Oct 2022)

**Domain**: Property & Tenancy Management (Kigali, Rwanda)  
**Polyglot Stack**: OpenJDK 11 (`javac -Werror`) + PostgreSQL 16 (`PL/pgSQL`) + TypeScript + React 18

## Societal Problem
Informal residential and commercial rent agreements rely on handwritten paper receipts and fragmented mobile-money SMS threads, leading to disputes over partial payments, arrears carry-overs, and security deposits.

## Architecture & Key Invariants
| Invariant | Enforcement Layer |
|---|---|
| **Oldest-First FIFO Arrears Waterfall** | Compiled **Java 11 (`RentStatementEngine.java`)** `long` integer allocator applies partial payments against chronological oldest unpaid months first |

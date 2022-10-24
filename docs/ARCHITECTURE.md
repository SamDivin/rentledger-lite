# Architecture Decision Records — RentLedger Lite

## ADR-001: OpenJDK 11 Integer FIFO Arrears & PDF-1.4 Statement Kernel
- **Context**: Partial rent payments across multiple overdue months frequently trigger landlord-tenant disagreements when calculated manually.
- **Decision**: Isolate financial allocation and PDF statement generation inside a compiled Java 11 engine (`java_src/RentStatementEngine.java`) using `Math.addExact` 64-bit `long` arithmetic and SHA-256 canonical digests.
- **Consequence**: Identical deterministic results across `TENANT` and `LANDLORD` endpoints and zero floating-point drift.

## ADR-002: Append-Only Reversals via PL/pgSQL Triggers
- **Decision**: Disallow `UPDATE`/`DELETE` on `rent_receipts` and `security_deposit_ledger` at the PostgreSQL trigger layer. Dishonored payments are neutralized solely by appending a linked `REVERSAL` receipt.

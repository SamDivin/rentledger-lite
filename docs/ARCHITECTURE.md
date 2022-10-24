# Architecture Decision Records — RentLedger Lite

## ADR-001: OpenJDK 11 Integer FIFO Arrears & PDF-1.4 Statement Kernel
- **Context**: Partial rent payments across multiple overdue months frequently trigger landlord-tenant disagreements when calculated manually.
- **Decision**: Isolate financial allocation and PDF statement generation inside a compiled Java 11 engine (`java_src/RentStatementEngine.java`) using `Math.addExact` 64-bit `long` arithmetic and SHA-256 canonical digests.
- **Consequence**: Identical deterministic results across `TENANT` and `LANDLORD` endpoints and zero floating-point drift.

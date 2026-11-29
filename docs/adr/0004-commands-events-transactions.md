# ADR-0004 — Commands, events and transactions

Date: 2026-11-29 · Status: Accepted

**Decision.** All state changes are validated commands executed inside one
SQLite transaction per action, including all event-subscriber reactions.
Each subscriber runs in its own savepoint. Events are persisted with optional
dedupe keys. Every module owns its tables exclusively.

**Why.** The brief requires no half-applied actions, isolated subscriber
failures, duplicate-event prevention, traceable consequences and a single
authoritative owner per data category. Doing reactions inside the transaction
(rather than an async outbox) gives atomicity without a recovery workflow,
which is affordable because the kernel is synchronous and in-memory.

**Consequences.** Command and subscriber code must be synchronous. Very long
simulation steps must be chunked (enforced by `clock.advance` limits).
Ownership is verified by architecture tests rather than by convention.

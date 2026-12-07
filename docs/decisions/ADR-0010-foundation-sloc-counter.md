# ADR-0010: Pin the Foundation SLOC Counter

- Status: Accepted for TL's D-10 slice review; independent QA confirmation pending
- Date: 2026-09-10
- Owner / Technical approver: TL
- Related: [FOUNDATION-001](../agent/M2_FOUNDATION_IMPLEMENTATION.md), [quality counting policy](../quality/QUALITY_GATES.md)
- Supersedes: none; no change to PO-owned inclusion policy or thresholds

## Context and Decision

Pin `scripts/count-sloc.py`, version `nomo-physical-v1`, SHA256 `23fc8aa0210bb11c3603831f975a123e2c5d6489944cb5b2dcae79aada2470d1`, for this delivery. It makes the existing provisional counting convention reproducible: report physical and nonblank/non-`#`/non-`//` lines for `.es`, `.rs`, `.py`, `.sh` under `src`, `tests`, `examples`, `scripts`, excluding generated/dependency directories. It conservatively retains other comment/docstring forms; it is not a language-aware parser.

TL inspected the implementation and the current product inventory: all required Nomo product behavior is in the four Etas files under `src/nomo`; the Python test driver and SLOC counter are engineering-only and not required for product execution. Directory labels alone never establish an exclusion. New runtime helpers, languages or file suffixes require a responsibility/inventory review and counter update; code must not evade counting through location, suffix or directory exclusions.

## Verification and Reversal

Run the pinned counter and independently cross-count product physical/SLOC lines during this review. Preserve raw lines and excluded-category totals in the D-10 handoff; report dependency/generated scale separately from handwritten product code. Any counter change requires a new fingerprint and reconciled totals, not a silent baseline change. QA confirmation and final milestone counting-policy acceptance remain pending; under D-10 they do not block this bounded coding/TL review.

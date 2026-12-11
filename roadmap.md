# Current tasks
- [x] Employee-only consent and timecard signatures; separate occurrence acknowledgment from management approval.
- [x] Deny trial paid features; remove organization-admin plan overrides.
- [x] Session-checked file delivery, immediate local logout clearing and revocation checks before every download.
- [x] Scope role lookups to same-organization management; require explicit invitation confirmation.
- [x] Deploy five functions; verify unauthenticated denial, trial denial, browser paths, 45 tests, database grants/triggers and lint.
- [ ] Validate actual paid employee signing end-to-end: waits on a legitimately active paid subscription and consenting employee; synthetic UI tests do not establish legal homologation.
- [ ] Replace externally hosted legacy document URLs when present: waits on private source files from the owner.

## Verification limits
- Existing previously issued signed URLs retain their original expiry (up to five minutes); new links are no longer issued.
- Forced disconnection blocks every new server request immediately; an idle open page clears at the next focus/request or within fifteen seconds. Files already downloaded cannot be revoked.
- Export UI checks the authoritative plan; existing browser-accessible reporting data cannot be made impossible to copy/export by a technical user without redesigning delivery.
- The consent text is a draft for legal review, not a claim of compliance certification.

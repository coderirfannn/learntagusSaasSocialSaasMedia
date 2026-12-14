# `workers/publishing` (Planned: Phase 6)

Claims due `publishing_jobs` with `FOR UPDATE SKIP LOCKED`, verifies exact `approved_version_id` and `approved_content_hash`, generates short-lived signed Storage URLs, runs Meta container creation/polling/publish, and reconciles ambiguous timeouts before any retry.

---
name: OpenAPI codegen output cleanup
description: Orval removes generated API files before validating the OpenAPI document.
---

Validate OpenAPI indentation before running code generation; a schema parse failure can leave the admin panel without its generated client files until codegen succeeds again.

**Why:** Orval cleans both generated output directories before parsing the specification, so a small YAML error becomes a visible Mini App import failure.

**How to apply:** After changing `lib/api-spec/openapi.yaml`, inspect the edited YAML and run the API codegen command immediately; do not treat a failed codegen as harmless.
---
name: Polling workflow ports
description: Workflow configuration for long-running Telegram polling services in this workspace
---

Console workflows for Telegram polling should run without a `waitForPort` requirement, even when the process also exposes a health endpoint.

**Why:** The process can bind its port successfully while Replit still marks a console workflow failed because the port is not forwarded as a preview service.

**How to apply:** Use `outputType: "console"` and omit `waitForPort` for a polling worker; reserve port waits for services whose primary purpose is an HTTP preview.
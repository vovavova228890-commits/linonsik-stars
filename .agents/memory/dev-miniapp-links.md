---
name: Environment-specific Telegram Mini App links
description: Telegram admin Mini App links must follow the environment-specific public host.
---

Development bot workflows should use the current public `REPLIT_DEV_DOMAIN` with `/admin/` and no admin session token, while production should use the stable published `.replit.app` URL with a signed admin token. Include a `bot` query parameter so one admin panel can select the correct bot API.

**Why:** A production URL can be unavailable before or during publishing, while the active development host is reachable from the workspace and can be shared when its private-development setting is disabled. The generated admin API client targets `/api-second`, so the primary bot Mini App must rewrite those requests to `/api`; the selected context must persist through in-app navigation.

**How to apply:** Keep development and production URL selection separate in bot keyboard code; include `bot=primary` or `bot=second` in generated `/admin/` links and preserve that context in session storage. The Replit “Private development URL” toggle must be off for an external browser or Telegram WebView to avoid a Replit sign-in screen.
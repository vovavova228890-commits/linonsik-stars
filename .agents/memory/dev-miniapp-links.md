---
name: Environment-specific Telegram Mini App links
description: Telegram admin Mini App links must follow the environment-specific public host.
---

Development bot workflows should use the current public `REPLIT_DEV_DOMAIN` with `/admin/` and no admin session token, while production should use the stable published `.replit.app` URL with a signed admin token.

**Why:** A production URL can be unavailable before or during publishing, while the active development host is reachable from the workspace and can be shared when its private-development setting is disabled. Development API routes already bypass the signed-token check; keeping the token only adds confusion without removing Replit's separate URL gate.

**How to apply:** Keep development and production URL selection separate in bot keyboard code; regenerate the admin link with `/admin` after restarting a bot. The Replit “Private development URL” toggle must be off for an external browser or Telegram WebView to avoid a Replit sign-in screen.
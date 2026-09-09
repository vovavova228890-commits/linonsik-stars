---
name: Environment-specific Telegram Mini App links
description: Telegram admin Mini App links must follow the environment-specific public host.
---

Development bot workflows should use the current public `REPLIT_DEV_DOMAIN` with `/admin/`, while production should use the stable published `.replit.app` URL.

**Why:** A production URL can be unavailable before or during publishing, while the active development host is reachable from the workspace and can be shared when its private-development setting is disabled.

**How to apply:** Keep development and production URL selection separate in bot keyboard code; regenerate the admin link with `/admin` after restarting a bot.
import app from "./app";
import { logger } from "./lib/logger";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");

  // Configure polling in development and webhook delivery in production.
  import("./bot/index")
    .then(({ configureTelegramDelivery }) => configureTelegramDelivery(app))
    .catch((e) => {
      logger.error({ err: e }, "Failed to start Telegram bot");
      console.error(e);
      process.exit(1);
    });  
});

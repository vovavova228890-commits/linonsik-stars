export function isPrimaryBotContext(): boolean {
  const queryBot = new URLSearchParams(window.location.search).get("bot");
  const botInstance = queryBot ?? window.sessionStorage.getItem("admin_bot_instance");
  return botInstance === "primary";
}

export function currentBotLabel(): string {
  return isPrimaryBotContext() ? "Bot 01" : "Bot 02";
}
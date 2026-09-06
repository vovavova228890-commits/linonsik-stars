const isSecondBot = process.env.BOT_INSTANCE === "second";

export function botTableName(name: string): string {
  return isSecondBot ? `bot2_${name}` : name;
}

export function botIndexName(name: string): string {
  return isSecondBot ? `bot2_${name}` : name;
}
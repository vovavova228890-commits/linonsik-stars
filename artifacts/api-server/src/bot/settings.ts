import { db } from "@workspace/db";
import { botSettingsTable } from "@workspace/db";
import { eq } from "drizzle-orm";

const DEFAULTS: Record<string, string> = {
  starsRate: "0.58",
  sellRate: "0.45",
  privatCard: "",
  monoCard: "",
  abankCard: "",
  paymentRecipient: "",
  reviewLink: "",
  reviewChannelId: "",   // @channelusername or -100xxxx — bot must be admin there
  premiumPrice1: "0",    // UAH price for 1 month
  premiumPrice3: "0",    // UAH price for 3 months
  premiumPrice6: "0",    // UAH price for 6 months
  premiumPrice12: "0",   // UAH price for 12 months
};

export async function getSetting(key: string): Promise<string> {
  const row = await db
    .select()
    .from(botSettingsTable)
    .where(eq(botSettingsTable.key, key))
    .limit(1);
  if (row.length > 0) return row[0].value;
  return DEFAULTS[key] ?? "";
}

export async function setSetting(key: string, value: string): Promise<void> {
  await db
    .insert(botSettingsTable)
    .values({ key, value })
    .onConflictDoUpdate({ target: botSettingsTable.key, set: { value } });
}

export async function getAllSettings(): Promise<Record<string, string>> {
  const rows = await db.select().from(botSettingsTable);
  const result = { ...DEFAULTS };
  for (const row of rows) {
    result[row.key] = row.value;
  }
  return result;
}

export function starsPrice(stars: number, ratePerStar: number): number {
  return Math.ceil(stars * ratePerStar);
}

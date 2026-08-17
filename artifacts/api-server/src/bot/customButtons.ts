import { asc } from "drizzle-orm";
import { db, botCustomButtonsTable } from "@workspace/db";
import { setCustomMenuButtonLabels } from "./keyboards";

export async function getCustomButtons() {
  return db
    .select()
    .from(botCustomButtonsTable)
    .orderBy(asc(botCustomButtonsTable.sortOrder), asc(botCustomButtonsTable.id));
}

export async function refreshCustomMenuButtons(): Promise<void> {
  const buttons = await getCustomButtons();
  setCustomMenuButtonLabels(buttons.map((button) => button.label));
}
import type { Kysely, Transaction } from "kysely";

import { db } from "@/be/db";
import type { DB } from "@/be/db/types";

export async function createSheetSlug(
  title: string,
  // The global client by default; pass a transaction so slug generation and
  // the subsequent write run on the same connection.
  executor: Kysely<DB> | Transaction<DB> = db,
): Promise<string> {
  const baseSlug =
    title
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || "untitled";

  // Find all slugs that start with this base
  const existingSlugs = await executor
    .selectFrom("Sheet")
    .where("slug", "like", `${baseSlug}%`)
    .select(["slug"])
    .execute();

  const slugSet = new Set(existingSlugs.map((s) => s.slug));

  if (!slugSet.has(baseSlug)) {
    return baseSlug;
  }

  let counter = 2;
  while (slugSet.has(`${baseSlug}-${counter}`)) {
    counter++;
  }

  return `${baseSlug}-${counter}`;
}

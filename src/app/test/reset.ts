"use server";
import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";

export async function resetTest() {
  await sql`DELETE FROM contacts WHERE wa_id = '996700000001'`;
  revalidatePath("/test");
}

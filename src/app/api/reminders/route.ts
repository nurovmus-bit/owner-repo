import { handleSchedule } from "@vercel/schedules";
import { runReminders } from "@/lib/reminders";

/** Vercel Schedules гана чакырат (ар 5 мүнөт, vercel.json) — ачык URL'и жок. */
export const POST = handleSchedule(async () => {
  console.log("[reminders]", JSON.stringify(await runReminders()));
});

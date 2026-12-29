import { handleSchedule } from "@vercel/schedules";
import { runDailyReport } from "@/lib/daily-report";

/** Vercel Schedules гана чакырат (күн сайын 20:00, vercel.json) — ачык URL'и жок. */
export const POST = handleSchedule(async () => {
  console.log("[daily-report]", JSON.stringify(await runDailyReport()));
});

import { handleUpload } from "@/lib/upload-route";

/** Менеджердин файл жүктөөсү (proxy.ts сырсөз менен коргойт). */
export const POST = (req: Request) => handleUpload(req, "Менеджер", (o) => o.stage !== "done");

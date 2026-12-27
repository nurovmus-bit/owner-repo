import type { Message } from "@/lib/db";
import type { FileRow } from "@/lib/files";
import FileGrid from "./FileGrid";
import { fmtTime } from "./labels";

const WHO: Record<string, string> = { ai: "🤖 AI", manager: "👤 Менеджер", customer: "" };

export default function Bubbles({ messages, files = [] }: { messages: Message[]; files?: FileRow[] }) {
  return (
    <div className="flex flex-col gap-2">
      {messages.map((m) =>
        m.sender === "system" ? (
          <div key={m.id} className="self-center text-xs text-rose-700 bg-rose-50 rounded-full px-3 py-1">
            {m.body}
          </div>
        ) : (
          <div key={m.id}
            className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm shadow-sm whitespace-pre-wrap ${
              m.direction === "in" ? "self-start bg-white" : m.sender === "ai" ? "self-end bg-emerald-100" : "self-end bg-sky-100"
            }`}>
            {WHO[m.sender] && <div className="text-[11px] font-semibold text-slate-500 mb-0.5">{WHO[m.sender]}</div>}
            {m.body}
            {files.some((f) => f.message_id === m.id) && <div className="mt-2 w-44"><FileGrid files={files.filter((f) => f.message_id === m.id)} base="/files" /></div>}
            <div className="text-[10px] text-slate-400 text-right mt-1">
              {fmtTime(m.created_at)} {m.direction === "out" && m.status ? `· ${m.status}` : ""}
            </div>
          </div>
        ),
      )}
    </div>
  );
}

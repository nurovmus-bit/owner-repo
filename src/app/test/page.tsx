import { sql, getHistory, type Contact } from "@/lib/db";
import { TEST_WA } from "@/lib/whatsapp";
import Bubbles from "@/components/Bubbles";
import TestForm from "./TestForm";
import { resetTest } from "./reset";

export const dynamic = "force-dynamic";
const TEST_NAME = "Тест кардар";

export default async function TestChat() {
  const [c] = await sql<Contact[]>`SELECT * FROM contacts WHERE wa_id = ${TEST_WA}`;
  const messages = c ? await getHistory(c.id, 100) : [];
  return (
    <div className="h-full overflow-y-auto p-8 flex gap-8">
      <div className="w-[380px] h-[680px] shrink-0 rounded-[2.5rem] border-[10px] border-slate-900 bg-[#efeae2] flex flex-col overflow-hidden shadow-xl">
        <div className="bg-emerald-800 text-white px-4 py-3">
          <div className="font-semibold">Panurtex</div>
          <div className="text-xs text-emerald-200">AI-менеджер · тест</div>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <Bubbles messages={messages} />
        </div>
        <TestForm waId={TEST_WA} name={TEST_NAME} />
      </div>
      <div className="max-w-md space-y-4 text-sm text-slate-600">
        <h1 className="text-2xl font-bold text-slate-900">Тест-чат</h1>
        <p>Бул жерде сиз <b>кардардын ордуна</b> жазасыз, AI-менеджер чыныгы WhatsApp&apos;тагыдай жооп берет.
          WhatsApp туташканга чейин ботту ушул жерден текшерип, «Билим базасын» оңдоп турсаңыз болот.</p>
        <p>Бул диалог «Диалогдор» бөлүмүндө да көрүнөт: ал жерден менеджер катары кийлигишип, статус коюп көрүңүз.</p>
        <form action={resetTest}>
          <button className="rounded-lg border px-3 py-1.5 hover:bg-white">🗑 Тест диалогду тазалоо</button>
        </form>
      </div>
    </div>
  );
}

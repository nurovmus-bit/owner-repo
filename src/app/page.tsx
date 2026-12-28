import ContactList from "@/components/ContactList";
import AutoRefresh from "@/components/AutoRefresh";

export const dynamic = "force-dynamic";

export default function Inbox() {
  return (
    <div className="flex h-full">
      <AutoRefresh ms={4000} />
      <ContactList />
      <div className="hidden md:flex flex-1 items-center justify-center text-slate-400">
        Сол жактан диалогду тандаңыз
      </div>
    </div>
  );
}

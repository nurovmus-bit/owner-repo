import type { FileRow } from "@/lib/files";
import { FileThumb } from "./FileGrid";

/** Чаттан келген сүрөттөрдү белгилөө (форманын ичинде, аты "file"). */
export default function FilePicker({ files, checked }: { files: FileRow[]; checked: (f: FileRow) => boolean }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-2">
      {files.map((f) => (
        <li key={f.id}>
          <label className="block relative rounded-lg border-2 overflow-hidden cursor-pointer has-checked:border-emerald-700">
            <input type="checkbox" name="file" value={f.id} defaultChecked={checked(f)} className="absolute top-2 left-2 size-6 accent-emerald-700" />
            <FileThumb f={f} base="/files" />
          </label>
        </li>
      ))}
    </ul>
  );
}

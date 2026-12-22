import { useEffect, useState } from "react";
import { NotebookPen, X } from "lucide-react";
import { createPortal } from "react-dom";
import { TOOL_NOTES, type ToolId } from "./toolNotes";

/* নোট বাটন (Playground টুল হেডারে): চাপ দিলে খাতায় লেখার মতো
   সম্পূর্ণ নোট শিট খোলে — এক জায়গাতেই সব। */

export function NoteButton({ tool, color, sub }: { tool: ToolId; color: string; sub: string }) {
  const [open, setOpen] = useState(false);
  const sections = TOOL_NOTES[tool];

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        aria-label="নোট দেখো" aria-haspopup="dialog"
        className="flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-bold transition-transform active:scale-95"
        style={{ background: `${color}26`, color, boxShadow: `inset 0 0 0 1.5px ${color}66` }}>
        <NotebookPen size={16} aria-hidden /> নোট
      </button>

      {open && createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog" aria-modal="true" aria-label="নোট">
          <button type="button" aria-label="নোট বন্ধ করো" onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" />
          <div className="pop-in relative flex max-h-[88dvh] w-full max-w-md flex-col rounded-t-[26px] bg-[var(--surface)] pb-safe sm:rounded-[26px]">
            <div className="flex items-center gap-2.5 px-5 pb-3 pt-5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full"
                style={{ background: `${color}26`, color }}>
                <NotebookPen size={19} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <h2 className="text-lg font-extrabold leading-tight">নোট</h2>
                <span className="block truncate text-xs font-semibold" style={{ color }}>
                  {sub} · খাতায় লেখার পয়েন্ট
                </span>
              </span>
              <button type="button" onClick={() => setOpen(false)} aria-label="বন্ধ করো"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--surface2)] text-[var(--dim)]">
                <X size={18} aria-hidden />
              </button>
            </div>
            <div className="space-y-4 overflow-y-auto px-5 pb-5">
              {sections.map((sec) => (
                <section key={sec.heading}>
                  <h3 className="mb-1.5 flex items-center gap-2 text-sm font-extrabold" style={{ color }}>
                    {sec.heading}
                    <span className="h-px flex-1" style={{ background: `${color}40` }} aria-hidden />
                  </h3>
                  <div className="overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--bg)]">
                    <table className="w-full table-fixed border-collapse text-left text-[13px]">
                      <colgroup><col className="w-[38%]" /><col /></colgroup>
                      <tbody>
                        {sec.rows.map(([k, v], i) => (
                          <tr key={k} className={i > 0 ? "border-t border-[var(--border)]/60" : ""}>
                            <td className="break-words px-3 py-2 align-middle font-mono font-bold leading-snug" style={{ color }}>{k}</td>
                            <td className="px-3 py-2 align-middle leading-snug">{v}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

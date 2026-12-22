import { useEffect, useRef, useState } from "react";
import { Play, RotateCcw } from "lucide-react";
import { api } from "./api";

/* SQLite Playground (ICT chapter 6): in-browser SQL with sample
   student/result tables; mutations replay from session history. */

const EXAMPLES: { name: string; sql: string }[] = [
  { name: "SELECT সব", sql: "SELECT * FROM student;" },
  { name: "WHERE", sql: "SELECT name, district\nFROM student\nWHERE district = 'Dhaka';" },
  { name: "ORDER BY", sql: "SELECT roll, marks\nFROM result\nWHERE subject = 'ICT'\nORDER BY marks DESC;" },
  {
    name: "JOIN",
    sql: "SELECT student.name, result.subject, result.marks\nFROM student\nJOIN result ON student.roll = result.roll\nWHERE result.subject = 'ICT';",
  },
  {
    name: "GROUP BY",
    sql: "SELECT subject, AVG(marks) AS avg_marks, MAX(marks) AS max_marks\nFROM result\nGROUP BY subject;",
  },
  { name: "INSERT", sql: "INSERT INTO student VALUES (9, 'Hasan Mahmud', 'XI', 'B', 'Cumilla');\nSELECT * FROM student;" },
  { name: "UPDATE", sql: "UPDATE result SET marks = 99\nWHERE roll = 5 AND subject = 'ICT';\nSELECT * FROM result WHERE roll = 5;" },
  { name: "DELETE", sql: "DELETE FROM student WHERE roll = 8;\nSELECT * FROM student;" },
];

export default function SqlPlayground() {
  const historyRef = useRef<string[]>([]);
  const [ready, setReady] = useState(false);
  const [sql, setSql] = useState(EXAMPLES[0]?.sql ?? "");
  const [active, setActive] = useState(EXAMPLES[0]?.name ?? "");
  const [tables, setTables] = useState<{ columns: string[]; values: (string | number | null)[][] }[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const exec = async (query: string, remember: boolean) => {
    setBusy(true); setError(null); setMessage(null);
    try {
      const res = await api.runSql({ sql: query, history: historyRef.current });
      if (res.error) { setTables([]); setError(res.error); return; }
      setTables(res.tables);
      if (remember) historyRef.current = [...historyRef.current, query].slice(-50);
      if (res.tables.length === 0) setMessage(`হয়ে গেছে ✓ (${res.modified}টি রো বদলেছে)`);
      setReady(true);
    } catch {
      setError("চলেনি। আবার চেষ্টা করো।");
    } finally { setBusy(false); }
  };

  useEffect(() => { void exec("SELECT * FROM student;", false); }, []);

  const reset = () => {
    historyRef.current = [];
    void exec("SELECT * FROM student;", false).then(() => setMessage("ডেটাবেজ রিসেট হয়েছে ✓"));
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="উদাহরণ কোয়েরি">
        {EXAMPLES.map((ex) => (
          <button key={ex.name} type="button" aria-pressed={active === ex.name}
            onClick={() => { setSql(ex.sql); setActive(ex.name); }}
            className={`h-9 truncate rounded-xl px-0.5 text-[12px] font-bold ${active === ex.name
              ? "bg-gradient-to-r from-[#e11d48] to-[#fb7185] text-white"
              : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
            {ex.name}
          </button>
        ))}
      </div>

      <label className="block">
        <span className="sr-only">SQL কোয়েরি লেখো</span>
        <textarea value={sql} onChange={(e) => { setSql(e.target.value); setActive(""); }}
          aria-label="SQL কোয়েরি লেখো" rows={4} spellCheck={false}
          className="w-full resize-y rounded-2xl border border-[var(--card-border)] bg-[#0b0e1f] p-3.5 font-mono text-[14px] leading-relaxed text-[#a5f3fc] outline-none focus:border-[#fb7185]" />
      </label>

      <div className="flex gap-2">
        <button type="button" onClick={() => void exec(sql, true)} disabled={busy}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#e11d48] to-[#fb7185] py-3 font-bold text-white disabled:opacity-50">
          <Play size={17} aria-hidden /> Run
        </button>
        <button type="button" onClick={reset} disabled={busy}
          aria-label="ডেটাবেজ রিসেট করো"
          className="card card-press flex items-center gap-1.5 rounded-2xl px-4 py-3 font-bold disabled:opacity-50">
          <RotateCcw size={16} aria-hidden /> Reset
        </button>
      </div>

      {!ready && <p className="text-center text-sm text-[var(--dim)]">SQLite লোড হচ্ছে…</p>}
      {error && <p role="alert" className="whitespace-pre-wrap rounded-2xl bg-[#ff5c7a]/10 p-3.5 font-mono text-sm text-[#ff8fa5]">{error}</p>}
      {message && <p className="rounded-2xl bg-[#2ee6a8]/10 p-3.5 font-semibold text-[#2ee6a8]">{message}</p>}

      {tables.map((t, ti) => (
        <div key={ti} className="overflow-x-auto rounded-2xl border border-[var(--card-border)]">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="bg-[var(--surface2)]">
                {t.columns.map((c) => <th key={c} className="whitespace-nowrap px-2.5 py-2.5 text-left align-middle font-bold">{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {t.values.map((row, ri) => (
                <tr key={ri} className={ri % 2 ? "bg-[var(--surface)]" : "bg-[var(--bg)]"}>
                  {row.map((v, ci) => (
                    <td key={ci} className="whitespace-nowrap px-2.5 py-2 align-middle">{v === null ? <span className="text-[var(--dim)]">NULL</span> : String(v)}</td>
                  ))}
                </tr>
              ))}
              {t.values.length === 0 && (
                <tr><td colSpan={t.columns.length} className="px-3 py-3 text-center text-[var(--dim)]">কোনো রো নেই</td></tr>
              )}
            </tbody>
          </table>
          <p className="bg-[var(--surface)] px-3 py-1.5 text-xs font-bold text-[var(--dim)]">{t.values.length}টি রো</p>
        </div>
      ))}
    </div>
  );
}

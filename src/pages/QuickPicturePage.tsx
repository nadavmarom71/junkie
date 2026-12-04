import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Mail, Target } from 'lucide-react';
import { useFinance, useFinanceSave } from '@/hooks/useFinance';
import { FinanceError, Loading } from '@/components/finance/FinanceUI';
import { dateLabel, money } from '@/lib/financeFormatters';
import '@/components/finance/finance.css';
import './quick.css';

type Checkpoint = { days: number; date: string; available: number | null; withoutExpectedIncome: number | null; bank: number | null };
type Exception = { code: string; kind: string; title: string; impact: number | null; action: string; href: string };
type Briefing = {
  asOf: string; verdict: 'green' | 'amber' | 'red' | 'unknown'; lines: string[];
  headline: { bank: number | null; bankAsOf: string; available: number | null; availableStatus: string; reserved: number | null; in30: Checkpoint | null; in60: Checkpoint | null; in90: Checkpoint | null; lowestPoint: number | null };
  collections: { total: number | null; overdue: number | null };
  exceptions: Exception[];
  goal: { configured: boolean; note?: string; target?: number; by?: string; current?: number | null; monthsLeft?: number; neededPerMonth?: number | null; recentAveragePerMonth?: number | null; projectedAtDeadline?: number | null; shortfallAtDeadline?: number | null; status?: string; basis?: string; plannedEvents?: { label: string; date: string; amount: number }[] };
  saving: { months: { month: string; received: number | null; saved: number | null }[]; average: number | null; complete: boolean; note?: string };
  receipts: { total: number; matched: number; ambiguous: number; noBankRow: number; needsAmount: number; duplicates: number; issuedMissing: number; issuedKnown: number };
  reliability: { status: string; issues: string[] };
};
type Payment = { id: string; date: string; amount: number; currency: string; merchant: string | null; account: string | null; originalAmount: { amount: number; currency: string } | null };
type EmailDoc = { id: string; direction: 'issued' | 'received'; vendor: string; subject: string; documentNumber: string | null; amount: number | null; currency: string | null; documentDate: string | null; cardLast4: string | null; status: string; url: string; payments: Payment[]; candidates?: Payment[]; duplicateOf: string | null };

const VERDICT = { green: ['בתזרים תקין', 'גם בלי הכנסות חדשות, 90 הימים הקרובים מכוסים עם מרווח.'], amber: ['תקין לחודש, לא ל־3 חודשים', 'בלי הכנסות חדשות, תוך 90 יום כמעט לא נשאר כסף. הגבייה הפתוחה היא מה שמחזיק את התמונה.'], red: ['לא בתזרים נכון', 'בלי הכנסות חדשות יש חוסר כבר בחודש הקרוב.'], unknown: ['תמונה חלקית', 'חסרים נתונים כדי לקבוע.'] } as const;
const GOAL = { on_track: 'בקצב', close: 'קרוב לקצב', off_track: 'לא בקצב', unknown: 'לא ידוע' } as Record<string, string>;
const STATUS: Record<string, string> = { matched: 'הותאם לחיוב', ambiguous: 'כמה חיובים אפשריים', no_bank_row: 'לא נמצא חיוב', needs_amount: 'אין סכום במייל', duplicate: 'כפילות', dismissed: 'לא עסקי', in_junkie: 'רשום בג׳אנקי', missing_in_junkie: 'חסר בג׳אנקי', review: 'לבדיקה' };

function Checkpoints({ h }: { h: Briefing['headline'] }) {
  return <div className="qk-cps">{[h.in30, h.in60, h.in90].filter(Boolean).map(c => <div key={c!.days} className="qk-cp">
    <span>בעוד {c!.days} יום</span>
    <strong className={(c!.withoutExpectedIncome ?? 0) < 0 ? 'qk-neg' : ''}>{money(c!.withoutExpectedIncome)}</strong>
    <small>בלי הכנסות חדשות</small>
    <b>{money(c!.available)}</b><small>עם הגבייה הצפויה</small>
  </div>)}</div>;
}

function GoalCard({ goal, saving }: { goal: Briefing['goal']; saving: Briefing['saving'] }) {
  const [editing, setEditing] = useState(!goal.configured);
  const [target, setTarget] = useState(String(goal.target ?? 100000));
  const [by, setBy] = useState(goal.by ?? '2027-06-30');
  const [events, setEvents] = useState(goal.plannedEvents ?? [{ label: 'חתונה', date: '2027-04-15', amount: 0 }]);
  const save = useFinanceSave();
  return <section className="fn-surface qk-goal">
    <div className="fn-section-head"><h2><Target size={18} /> יעד חיסכון</h2>{goal.configured && <button className="fn-link" onClick={() => setEditing(!editing)}>{editing ? 'סגירה' : 'עריכה'}</button>}</div>
    {goal.configured && !editing && <>
      <p className="qk-goal-line"><strong>{money(goal.target)}</strong> עד {dateLabel(goal.by, true)} · <span className={`qk-badge qk-${goal.status}`}>{GOAL[goal.status || 'unknown']}</span></p>
      <div className="qk-goal-grid">
        <div><span>יש היום (פנוי)</span><b>{money(goal.current)}</b></div>
        <div><span>צריך לחסוך בחודש</span><b>{money(goal.neededPerMonth)}</b></div>
        <div><span>הקצב ב־3 חודשים</span><b className={(goal.recentAveragePerMonth ?? 0) < 0 ? 'qk-neg' : ''}>{money(goal.recentAveragePerMonth)}</b></div>
        <div><span>בקצב הזה, ביעד</span><b>{money(goal.projectedAtDeadline)}</b></div>
      </div>
      {!!goal.plannedEvents?.length && <p className="fn-footnote">כולל הוצאות מתוכננות: {goal.plannedEvents.map(e => `${e.label} ${money(e.amount)} (${dateLabel(e.date)})`).join(' · ')}</p>}
      <details className="fn-details"><summary>איך זה מחושב</summary><p className="fn-footnote">{goal.basis}</p>
        <ul>{saving.months.map(m => <li key={m.month}>{m.month}: נכנס {money(m.received)} · נשאר אחרי הכול {money(m.saved)}</li>)}</ul>{saving.note && <p className="fn-notice">{saving.note}</p>}</details>
    </>}
    {editing && <form className="fn-form" onSubmit={e => { e.preventDefault(); save.mutate({ path: '/savings-goal', body: { target: Number(target), by, plannedEvents: events.filter(ev => ev.label && ev.amount >= 0) } }, { onSuccess: () => setEditing(false) }); }}>
      <div className="fn-form-grid"><label>כמה ₪<input type="number" min="1" value={target} onChange={e => setTarget(e.target.value)} required /></label><label>עד מתי<input type="date" value={by} onChange={e => setBy(e.target.value)} required /></label></div>
      <p className="fn-muted">הוצאות גדולות מתוכננות בדרך (חתונה, מתנות). סכום 0 אם עוד לא ידוע.</p>
      {events.map((ev, i) => <div className="fn-form-grid" key={i}>
        <label>מה<input value={ev.label} onChange={e => setEvents(events.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} /></label>
        <label>מתי<input type="date" value={ev.date} onChange={e => setEvents(events.map((x, j) => j === i ? { ...x, date: e.target.value } : x))} /></label>
        <label>כמה ₪ (נטו אחרי מתנות)<input type="number" min="0" value={ev.amount} onChange={e => setEvents(events.map((x, j) => j === i ? { ...x, amount: Number(e.target.value) } : x))} /></label>
      </div>)}
      <button type="button" className="fn-link" onClick={() => setEvents([...events, { label: '', date: by, amount: 0 }])}>+ הוצאה מתוכננת</button>
      <button className="fn-primary" disabled={save.isPending}>{save.isPending ? 'שומר…' : 'שמירת היעד'}</button><FinanceError error={save.error} />
    </form>}
  </section>;
}

function EmailReceipts() {
  const q = useFinance<{ documents: EmailDoc[]; summary: Briefing['receipts'] }>('/email-documents');
  const save = useFinanceSave();
  const [all, setAll] = useState(false);
  if (q.isPending) return <Loading label="טוען קבלות מהמייל…" />;
  if (q.error) return <FinanceError error={q.error} retry={() => void q.refetch()} />;
  const s = q.data.summary;
  const open = q.data.documents.filter(d => all || ['ambiguous', 'no_bank_row', 'needs_amount', 'missing_in_junkie', 'review'].includes(d.status));
  return <section className="fn-surface">
    <div className="fn-section-head"><h2><Mail size={18} /> קבלות מהמייל</h2><button className="fn-link" onClick={() => setAll(!all)}>{all ? 'רק מה שפתוח' : `הכול (${s.total})`}</button></div>
    {!s.total ? <p className="fn-muted">עוד לא נקלטו מיילים. אחרי התקנת סקריפט ה־Gmail הקבלות יופיעו כאן בכל שעה.</p> : <p className="qk-receipt-sum">{s.matched} הותאמו אוטומטית לחיוב · {s.ambiguous + s.noBankRow + s.needsAmount} פתוחות · {s.duplicates} כפילויות{s.issuedMissing ? ` · ${s.issuedMissing} קבלות שהפקת חסרות בג׳אנקי` : ''}</p>}
    <ul className="qk-docs">{open.slice(0, 60).map(d => <li key={d.id}>
      <div className="qk-doc-main"><strong>{d.vendor}</strong><small>{dateLabel(d.documentDate, true)}{d.documentNumber ? ` · #${d.documentNumber}` : ''}{d.cardLast4 ? ` · כרטיס ${d.cardLast4}` : ''}</small></div>
      <b>{d.amount === null ? '—' : money(d.amount, d.currency || 'ILS')}</b>
      <span className={`qk-badge qk-doc-${d.status}`}>{STATUS[d.status] || d.status}</span>
      <div className="qk-doc-actions">
        <a className="fn-link" href={d.url} target="_blank" rel="noreferrer">המייל והקבלה</a>
        {d.status === 'ambiguous' && d.candidates?.map(c => <button key={c.id} className="fn-secondary" disabled={save.isPending} onClick={() => save.mutate({ path: `/email-documents/${encodeURIComponent(d.id)}`, body: { bankId: c.id } })}>זה החיוב: {dateLabel(c.date)} · {money(c.amount)}</button>)}
        {d.direction === 'received' && !['dismissed', 'matched'].includes(d.status) && <button className="fn-link" disabled={save.isPending} onClick={() => save.mutate({ path: `/email-documents/${encodeURIComponent(d.id)}`, body: { status: 'not_business' } })}>לא עסקי</button>}
      </div>
      {d.status === 'matched' && d.payments[0] && <small className="qk-doc-proof">חיוב: {d.payments[0].merchant} · {dateLabel(d.payments[0].date)} · {money(d.payments[0].amount)} · {d.payments[0].account}</small>}
    </li>)}</ul>
    <FinanceError error={save.error} />
  </section>;
}

export default function QuickPicturePage() {
  const q = useFinance<Briefing>('/briefing');
  const b = q.data;
  return <main className="fn-app fn-theme qk" dir="rtl">
    <header className="qk-head"><div><h1>תמונה מהירה</h1><p className="fn-muted">מה יש, מה יורד, מה דורש ממך משהו.</p></div><Link className="fn-link" to="/finance">לתמונה המלאה <ArrowLeft size={15} /></Link></header>
    <FinanceError error={q.error} retry={() => void q.refetch()} />{q.isPending && <Loading label="מחשב את התמונה…" />}
    {b && <>
      <section className={`fn-surface qk-verdict qk-v-${b.verdict}`} aria-live="polite">
        <span className="qk-verdict-title">{VERDICT[b.verdict][0]}</span><p>{VERDICT[b.verdict][1]}</p>
        <ul className="qk-lines">{b.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
        <small>נכון ל־{dateLabel(b.asOf, true)} · יתרות בנק מ־{dateLabel(b.headline.bankAsOf, true)}{b.reliability.status === 'incomplete' ? ' · חלק מהנתונים חלקיים' : ''}</small>
      </section>
      <div className="qk-heads">
        <div className="fn-surface qk-stat"><span>בבנק</span><strong>{money(b.headline.bank)}</strong></div>
        <div className="fn-surface qk-stat"><span>פנוי אחרי התחייבויות</span><strong>{money(b.headline.available)}</strong><small>שמור בצד {money(b.headline.reserved)}</small></div>
        <div className="fn-surface qk-stat"><span>חייבים לך</span><strong>{money(b.collections.total)}</strong>{!!b.collections.overdue && <small className="qk-neg">{money(b.collections.overdue)} באיחור</small>}</div>
      </div>
      <section className="fn-surface"><div className="fn-section-head"><h2>לאן זה הולך</h2><span className="fn-muted">נקודת שפל: {money(b.headline.lowestPoint)}</span></div><Checkpoints h={b.headline} /></section>
      <section className="fn-surface"><div className="fn-section-head"><h2>מה דורש ממך משהו</h2><span className="fn-muted">לפי השפעה על הכסף</span></div>
        {b.exceptions.length ? <ol className="qk-ex">{b.exceptions.map((e, i) => <li key={i} className={`qk-ex-${e.kind}`}><div><strong>{e.title}</strong><small>{e.action}</small></div><Link className="fn-link" to={e.href}>לטיפול <ArrowLeft size={14} /></Link></li>)}</ol> : <p className="fn-muted">אין כרגע חריגים.</p>}
      </section>
      <GoalCard goal={b.goal} saving={b.saving} />
      <EmailReceipts />
    </>}
  </main>;
}

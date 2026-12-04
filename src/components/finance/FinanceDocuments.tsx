import { useState } from 'react';
import { ArrowUpLeft, FileText, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useFinance } from '@/hooks/useFinance';
import { dateLabel, money } from '@/lib/financeFormatters';
import { Empty, FinanceError, FinanceSheet, Loading } from './FinanceUI';
import './financeDocuments.css';

const KINDS = {
  receipt: 'קבלה',
  tax_invoice: 'חשבונית מס',
  tax_invoice_receipt: 'חשבונית מס / קבלה',
  payment_request: 'מסמך דרישת תשלום',
  credit: 'זיכוי',
  supplier_document: 'מסמך ספק',
  other: 'מסמך אחר',
};
const MATCH_LABELS = {
  matched: 'הותאם לבנק',
  partial: 'הותאם חלקית',
  unmatched: 'טרם הותאם לבנק',
  review: 'נדרשת בדיקת סכום',
  unknown: 'מידע הבנק לא זמין',
};
const SOURCE_LABELS: Record<string, string> = {
  sumit_export: 'SUMIT',
  sumit: 'SUMIT',
  receipt_inbox: 'תיבת הקבלות',
  involoops: 'InvoLoops',
};
const DOCUMENT_LABELS: Record<string, string> = {
  draft: 'טיוטה', pending: 'ממתין לבדיקה', processed: 'נקלט', ignored: 'הוחרג', issued: 'הופק', final: 'סופי',
};
const TRANSACTION_PAYMENT_LABELS: Record<string, string> = {
  paid: 'שולם לפי העסקה', pending: 'ממתין לתשלום לפי העסקה', overdue: 'באיחור לפי העסקה',
};

type Document = {
  id: string; direction: 'issued' | 'received'; kind: keyof typeof KINDS;
  number: string | null; date: string | null; party: string | null; description: string | null;
  amount: number | null; currency: string | null; source: string | null; paymentMethod: string | null;
  documentStatus: string | null; allocationNumber: string | null; relatedDocument: string | null; url: string | null;
  transaction: {id: string; description: string; category: string | null; date: string | null; amount: number | null; currency: string | null; paymentStatus: string | null} | null;
  status: keyof typeof MATCH_LABELS; matchedAmount: number | null;
  payments: {id: string; date: string; name: string | null; account: string | null; amount: number; currency: string}[];
};
type Library = {documents: Document[]; coverage: {bank: boolean; transactions: boolean; received: boolean}};

const normalize = (value: string) => value.normalize('NFKC').trim().toLocaleLowerCase('he-IL');
const party = (document: Document) => document.party || document.description || KINDS[document.kind];
const date = (value: string | null) => value ? dateLabel(value, true) : 'תאריך לא זמין';
const amount = (value: number | null, currency: string | null) =>
  value === null ? 'סכום לא זמין' : currency && /^[A-Z]{3}$/.test(currency) ? money(value, currency) : `${value.toLocaleString('he-IL')} · מטבע לא רשום`;
const source = (value: string | null) => value ? SOURCE_LABELS[value] || value : 'מקור לא זמין';
const externalLink = (value: string | null) => {
  try { return value && new URL(value).protocol === 'https:' ? value : null; }
  catch { return null; }
};

function MatchStatus({document}: {document: Document}) {
  return <span className={`fn-doc-match fn-doc-match-${document.status}`}>{MATCH_LABELS[document.status]}</span>;
}

function DocumentDetails({document, coverage}: {document: Document; coverage: Library['coverage']}) {
  const file = externalLink(document.url);
  return <div className="fn-doc-detail">
    <div className="fn-doc-detail-title">
      <div><strong>{party(document)}</strong><small>{document.description && document.description !== party(document) ? document.description : KINDS[document.kind]}</small></div>
      <bdi>{amount(document.amount, document.currency)}</bdi>
    </div>
    <dl className="fn-doc-facts">
      <div><dt>תאריך המסמך</dt><dd>{date(document.date)}</dd></div>
      <div><dt>מקור</dt><dd>{source(document.source)}</dd></div>
      <div><dt>מספר מסמך</dt><dd><bdi>{document.number || 'לא רשום'}</bdi></dd></div>
      <div><dt>מצב המסמך</dt><dd>{document.documentStatus ? DOCUMENT_LABELS[document.documentStatus] || document.documentStatus : 'לא רשום'}</dd></div>
      <div><dt>אמצעי תשלום במסמך</dt><dd>{document.paymentMethod || 'לא רשום'}</dd></div>
      <div><dt>מספר הקצאה</dt><dd><bdi>{document.allocationNumber || 'לא מופיע ברישום'}</bdi></dd></div>
      {document.relatedDocument && <div><dt>מסמך קשור</dt><dd>{document.relatedDocument}</dd></div>}
    </dl>
    {file && <a className="fn-secondary" href={file} target="_blank" rel="noopener noreferrer">פתיחת הקובץ המקורי <ArrowUpLeft size={15}/></a>}
    <section className="fn-doc-detail-section">
      <h3>עסקה בג׳אנקי</h3>
      {document.transaction ? <div className="fn-doc-linked"><strong>{document.transaction.description}</strong>
        <small>{date(document.transaction.date)} · {document.transaction.category || 'ללא קטגוריה'}</small>
        {document.transaction.paymentStatus && TRANSACTION_PAYMENT_LABELS[document.transaction.paymentStatus] && <small>{TRANSACTION_PAYMENT_LABELS[document.transaction.paymentStatus]}</small>}
        <bdi>{amount(document.transaction.amount, document.transaction.currency)}</bdi>
      </div>
        : <p>{coverage.transactions ? 'טרם שויך לעסקה' : 'לא ניתן לטעון כרגע את העסקאות המקושרות'}</p>}
    </section>
    <section className="fn-doc-detail-section">
      <div className="fn-doc-line"><h3>תשלומים שהותאמו</h3><MatchStatus document={document}/></div>
      {document.payments.length ? <><ul className="fn-doc-payments">{document.payments.map(payment => <li className="fn-doc-line" key={payment.id}>
        <span><strong>{payment.name || 'תנועת בנק'}</strong><small>{date(payment.date)}{payment.account ? ` · ${payment.account}` : ''}</small></span>
        <bdi>{amount(payment.amount, payment.currency)}</bdi>
      </li>)}</ul><div className="fn-doc-line"><strong>סך הסכום שהותאם</strong><bdi>{amount(document.matchedAmount, document.currency)}</bdi></div></>
      : <p>{coverage.bank ? 'אין תנועת בנק משויכת למסמך הזה.' : 'לא ניתן לטעון כרגע את ההתאמות.'}</p>}
      <Link className="fn-link" to="?view=connections">לחיבורים והתאמות <ArrowUpLeft size={14}/></Link>
    </section>
  </div>;
}

const PAGE_SIZE = 25;
export default function FinanceDocuments() {
  const query = useFinance<Library>('/documents');
  const [direction, setDirection] = useState<Document['direction']>('issued');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [match, setMatch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const library = query.data;
  const directionAvailable = direction === 'issued' ? library?.coverage.bank : library?.coverage.received;
  const validDates = !from || !to || from <= to;
  const term = normalize(search);
  const filtered = (library?.documents || []).filter(document => document.direction === direction &&
    (!kind || document.kind === kind) && (!match || document.status === match) &&
    (!from || document.date && document.date >= from) && (!to || document.date && document.date <= to) &&
    (!term || normalize([document.party, document.number, document.description, document.allocationNumber, document.transaction?.description].join(' ')).includes(term)));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const offset = (currentPage - 1) * PAGE_SIZE;
  const detail = library?.documents.find(document => document.id === selected && document.direction === direction);

  return <section className="fn-page fn-documents" aria-labelledby="fn-doc-title">
    <header className="fn-doc-header">
      <div><h1 id="fn-doc-title">חשבוניות וקבלות</h1><p className="fn-muted">מסמכים, העסקאות שאליהן שויכו ותשלומים שהותאמו בבנק.</p></div>
      <Link className="fn-secondary" to={direction === 'issued' ? '?view=connections' : '/receipts'}>
        {direction === 'issued' ? 'לייבוא מסמכי SUMIT' : 'לטיפול בתיבת הקבלות'} <ArrowUpLeft size={15}/>
      </Link>
    </header>
    <div className="fn-surface fn-doc-register">
      <div className="fn-doc-switch" role="group" aria-label="כיוון המסמך">
        {(['issued', 'received'] as const).map(tab => <button type="button" key={tab} aria-pressed={direction === tab} onClick={() => {
          setDirection(tab); setKind(''); setMatch(''); setPage(1); setSelected(null);
        }}>{tab === 'issued' ? 'מסמכים שהפקתי' : 'מסמכים שקיבלתי'}</button>)}
      </div>
      <div className="fn-doc-filters">
        <label className="fn-doc-search">חיפוש <span><Search size={17}/><input type="search" placeholder="לקוח, ספק או מספר מסמך" value={search} onChange={event => {setSearch(event.target.value); setPage(1);}}/></span></label>
        {direction === 'issued' && <label>סוג מסמך<select value={kind} onChange={event => {setKind(event.target.value); setPage(1);}}>
          <option value="">כל הסוגים</option>
          {Object.entries(KINDS).filter(([value]) => value !== 'supplier_document').map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select></label>}
        <label>התאמה לבנק<select value={match} onChange={event => {setMatch(event.target.value); setPage(1);}}>
          <option value="">כל המצבים</option>
          {Object.entries(MATCH_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>מתאריך<input type="date" value={from} max={to || undefined} onChange={event => {setFrom(event.target.value); setPage(1);}}/></label>
        <label>עד תאריך<input type="date" value={to} min={from || undefined} onChange={event => {setTo(event.target.value); setPage(1);}}/></label>
      </div>
      {!validDates && <p role="alert">תאריך הסיום צריך להיות מתאריך ההתחלה ואילך.</p>}
      {query.isPending && <Loading label="טוען חשבוניות וקבלות…"/>}
      <FinanceError error={query.error} retry={() => void query.refetch()}/>
      {!query.error && library && !directionAvailable && <p className="fn-error" role="alert">מקור המסמכים לא זמין כרגע. <button className="fn-link" onClick={() => void query.refetch()}>לנסות שוב</button></p>}
      {!query.error && library && directionAvailable && validDates && <>
        <div className="fn-doc-result-count" aria-live="polite">{filtered.length} מסמכים</div>
        {filtered.length ? <ul className="fn-doc-list">{filtered.slice(offset, offset + PAGE_SIZE).map(document => <li key={document.id}>
          <button type="button" className="fn-doc-row" onClick={() => setSelected(document.id)}>
            <FileText size={19} aria-hidden="true"/>
            <span className="fn-doc-party"><strong>{party(document)}</strong><small>{document.number && <><bdi>#{document.number}</bdi> · </>}{KINDS[document.kind]} · {source(document.source)}</small></span>
            <span className="fn-doc-date">{date(document.date)}</span><MatchStatus document={document}/>
            <bdi className="fn-doc-amount">{amount(document.amount, document.currency)}</bdi>
          </button>
        </li>)}</ul> : <Empty title="אין מסמכים בתצוגה הזאת">אפשר לשנות את החיפוש או את הטווח, או לטעון מסמכים ממסך הייבוא.</Empty>}
        {pages > 1 && <nav className="fn-pagination" aria-label="עמודי מסמכים">
          <button className="fn-secondary" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>הקודם</button>
          <span>עמוד {currentPage} מתוך {pages}</span>
          <button className="fn-secondary" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>הבא</button>
        </nav>}
      </>}
    </div>
    <FinanceSheet open={!!detail} onClose={() => setSelected(null)} title={detail ? KINDS[detail.kind] : 'פרטי מסמך'}>
      {detail && library && <DocumentDetails document={detail} coverage={library.coverage}/>}
    </FinanceSheet>
  </section>;
}

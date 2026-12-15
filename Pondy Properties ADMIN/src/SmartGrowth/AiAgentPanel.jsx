// WhatsApp AI Agent — the admin page (owner, 15 Dec 2026). A port of
// PM_Matri_Admin's AI agent pages (AI Handled, My Assistance, AI Training,
// Settings) for the ONE AI agent that answers the shared WhatsApp number for
// Rent Pondy, Pondy Property and Pondy Job (engine: rentpondy-api
// SmartGrowth/engine/aiAgent.js, API /sg/ai/*).
//
// PORTABLE ON PURPOSE: the same file is copied into the Pondy Property admin
// (react-bootstrap) and the Pondy Job admin (Vite, no Bootstrap). So: plain
// elements, its own aia- prefixed CSS (aiAgent.css), and no app imports. Each
// admin hands it one function:
//
//   call(method, path, { params, body }) -> Promise<data>   (throws Error(message))
//
// where path is '/overview', '/leads', ... ; Rent Pondy calls /sg/ai/* itself,
// PP and PJ go through their own backend, which adds the business key (the
// server then forces that business, whatever `brand` says).
//
// Props: call, brands = [{ key, label }] (more than one = a business picker;
// Rent Pondy's admin sees all three), title.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import './aiAgent.css';

const TABS = [
  { key: 'leads', label: '🤖 AI Handled' },
  { key: 'assist', label: '🙋 My Assistance' },
  { key: 'training', label: '🎓 AI Training' },
  { key: 'settings', label: '⚙️ Settings' },
];

const STAGES = {
  new: 'New', template: 'Template sent', waiting: 'Waiting for a reply', contacted: 'Written to', talking: 'Talking',
  interested: 'Interested', will_pay: 'Will pay', pay_sent: 'Payment link sent', won: 'Paid', lost: 'Closed',
};

function when(v) {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });
}
function phoneOf(p) {
  const d = String(p || '').replace(/\D+/g, '');
  if (d.length === 12 && d.startsWith('91')) return '+91 ' + d.slice(2, 7) + ' ' + d.slice(7);
  return p || '';
}
const usd = (n) => '$' + (Number(n) || 0).toFixed(Number(n) >= 1 ? 2 : 4);

function Note({ msg, onClose }) {
  if (!msg || !msg.text) return null;
  return (
    <div className={'aia-note ' + (msg.type || 'info')}>
      <span>{msg.text}</span>
      {onClose && <button type="button" className="aia-x" onClick={onClose}>×</button>}
    </div>
  );
}

// ── AI Handled ─────────────────────────────────────────────────────────────

function Chat({ call, brand, phone, onClose, onChanged }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { setD(await call('get', '/chat', { params: { brand, phone } })); setErr(''); }
    catch (e) { setErr(e.message); }
  }, [call, brand, phone]);
  useEffect(() => { load(); }, [load]);
  const open = d && (d.cards || []).find((c) => !c.closedAt);
  const stop = async () => {
    if (!open || !window.confirm('Stop the AI for this customer? Your team takes over the chat.')) return;
    setBusy(true);
    try { await call('post', '/close', { params: { brand }, body: { id: open._id } }); await load(); onChanged && onChanged(); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <div className="aia-drawer-back" onClick={onClose}>
      <div className="aia-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="aia-drawer-head">
          <div>
            <b>{phoneOf(phone)}</b>
            {open && <span className="aia-pill on">{STAGES[open.stage] || open.stage}</span>}
          </div>
          <div className="aia-row">
            {open && <button type="button" className="aia-btn danger sm" disabled={busy} onClick={stop}>Stop AI (staff take over)</button>}
            <button type="button" className="aia-btn sm" onClick={load}>↻</button>
            <button type="button" className="aia-btn sm" onClick={onClose}>Close</button>
          </div>
        </div>
        <Note msg={err ? { type: 'bad', text: err } : null} />
        {!d && !err && <div className="aia-mini">Loading…</div>}
        {d && (d.cards || []).map((c) => (
          <div key={c._id} className="aia-card-sum">
            <div className="aia-row between">
              <b>{c.name || 'Customer'}{c.refId ? ' · ' + c.refId : ''}</b>
              <span className="aia-mini">{when(c.startedAt)}{c.closedAt ? ' → ' + when(c.closedAt) + ' (' + (c.outcome || 'closed') + ')' : ''}</span>
            </div>
            {c.objection && <div className="aia-mini">Objection: {c.objection}</div>}
            {c.nextFollowAt && !c.closedAt && <div className="aia-mini">Next follow-up: {when(c.nextFollowAt)}</div>}
            {c.summary && <div className="aia-summary">{String(c.summary).slice(-800)}</div>}
          </div>
        ))}
        <div className="aia-chat">
          {d && d.rows.length === 0 && <div className="aia-mini">No messages yet.</div>}
          {d && d.rows.map((r, i) => (
            <div key={i} className={'aia-msg ' + r.role}>
              <div className="aia-bub">{r.text}</div>
              <div className="aia-mini">{r.role === 'assistant' ? 'AI · ' : r.role === 'event' ? 'Event · ' : r.role === 'error' ? 'Error · ' : ''}{when(r.at)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Leads({ call, brand, ov, reloadOv }) {
  const [status, setStatus] = useState('open');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState(null);
  const [chat, setChat] = useState('');
  const [startNo, setStartNo] = useState('');
  const load = useCallback(async () => {
    try { setD(await call('get', '/leads', { params: { brand, status, q, page } })); }
    catch (e) { setMsg({ type: 'bad', text: e.message }); }
  }, [call, brand, status, q, page]);
  useEffect(() => { load(); }, [load]);
  const start = async () => {
    setMsg(null);
    try {
      const r = await call('post', '/start', { params: { brand }, body: { phone: startNo } });
      setMsg({ type: r.ok || r.success ? 'ok' : 'warn', text: r.message || r.why || (r.ok ? 'Started - the AI has written to them.' : 'Could not start.') });
      if (r.ok || r.success) { setStartNo(''); load(); reloadOv(); }
    } catch (e) { setMsg({ type: 'bad', text: e.message }); }
  };
  const pages = d ? Math.max(1, Math.ceil(d.total / d.per)) : 1;
  const t = ov || {};
  return (
    <>
      <div className="aia-tiles">
        <div className="aia-tile"><div className="n">{t.openLeads ?? '–'}</div><div className="l">Open AI chats</div></div>
        <div className="aia-tile good"><div className="n">{t.week ? t.week.won : '–'}</div><div className="l">Paid this week</div></div>
        <div className="aia-tile good"><div className="n">{t.today ? t.today.won : '–'}</div><div className="l">Paid today</div></div>
        <div className="aia-tile"><div className="n">{t.today ? t.today.messages : '–'}</div><div className="l">AI messages today</div></div>
        <div className="aia-tile"><div className="n">{t.week ? t.week.peopleTalkedTo : '–'}</div><div className="l">People talked to (7 days)</div></div>
        <div className="aia-tile wait"><div className="n">{t.today ? usd(t.today.costUsd) : '–'}</div><div className="l">AI cost today</div></div>
      </div>
      <div className="aia-row wrap">
        {['open', 'won', 'lost', 'all'].map((s) => (
          <button key={s} type="button" className={'aia-btn sm' + (status === s ? ' on' : '')} onClick={() => { setStatus(s); setPage(1); }}>
            {{ open: 'Talking now', won: 'Paid', lost: 'Closed', all: 'All' }[s]}
          </button>
        ))}
        <input className="aia-in" style={{ width: 170 }} placeholder="Search mobile…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <span className="aia-grow" />
        <input className="aia-in" style={{ width: 150 }} placeholder="10-digit mobile" value={startNo} onChange={(e) => setStartNo(e.target.value)} />
        <button type="button" className="aia-btn primary sm" disabled={!/\d{10}/.test(startNo.replace(/\D+/g, ''))} onClick={start}>Start AI chat</button>
      </div>
      <Note msg={msg} onClose={() => setMsg(null)} />
      <div className="aia-wrap">
        <table className="aia-table">
          <thead><tr><th>Customer</th><th>Stage</th><th>Last message</th><th>Follow-ups</th><th>Started</th><th /></tr></thead>
          <tbody>
            {d && d.rows.length === 0 && <tr><td colSpan={6} className="aia-mini">Nothing here yet.</td></tr>}
            {d && d.rows.map((r) => (
              <tr key={r.id} className="click" onClick={() => setChat(r.phone)}>
                <td><b>{r.name || '—'}</b><div className="aia-mini">{phoneOf(r.phone)} · {r.source}</div></td>
                <td>
                  <span className={'aia-pill ' + (r.outcome === 'paid' ? 'on' : r.closedAt ? 'off' : 'wait')}>{r.outcome === 'paid' ? 'Paid' : r.closedAt ? (r.outcome || 'Closed') : (STAGES[r.stage] || r.stage)}</span>
                  {r.objection && <div className="aia-mini">{r.objection}</div>}
                </td>
                <td style={{ maxWidth: 360 }}>
                  {r.last ? <><span className="aia-mini">{r.last.who === 'ai' ? 'AI: ' : 'Customer: '}</span>{r.last.text}<div className="aia-mini">{when(r.last.at)} · {r.messages} msgs</div></> : <span className="aia-mini">—</span>}
                </td>
                <td className="aia-nowrap">{r.followN || 0}{r.nextFollowAt && !r.closedAt ? <div className="aia-mini">next {when(r.nextFollowAt)}</div> : null}</td>
                <td className="aia-nowrap aia-mini">{when(r.startedAt)}</td>
                <td><button type="button" className="aia-btn sm">Chat</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {d && (
        <div className="aia-row aia-mini" style={{ marginTop: 8 }}>
          <button type="button" className="aia-btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Prev</button>
          <span>Page {page} of {pages} · {d.total} in all</span>
          <button type="button" className="aia-btn sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next ›</button>
        </div>
      )}
      {chat && <Chat call={call} brand={brand} phone={chat} onClose={() => setChat('')} onChanged={() => { load(); reloadOv(); }} />}
    </>
  );
}

// ── My Assistance ──────────────────────────────────────────────────────────

function Assist({ call, brand }) {
  const [d, setD] = useState(null);
  const [f, setF] = useState({ phone: '', name: '', kind: '', note: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { setD(await call('get', '/assist', { params: { brand } })); }
    catch (e) { setMsg({ type: 'bad', text: e.message }); }
  }, [call, brand]);
  useEffect(() => { load(); }, [load]);
  const kinds = (d && d.kinds) || [];
  const kindLabel = (k) => (kinds.find((x) => x.key === k) || {}).label || k;
  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await call('post', '/assist', { params: { brand }, body: { ...f, kind: f.kind || (kinds[0] && kinds[0].key) } });
      setMsg({ type: 'ok', text: r.message || 'Queued.' });
      setF({ phone: '', name: '', kind: f.kind, note: '' });
      load();
    } catch (e) { setMsg({ type: 'bad', text: e.message }); }
    setBusy(false);
  };
  const cancel = async (id) => {
    try { await call('post', '/assist/' + id + '/cancel', { params: { brand } }); load(); }
    catch (e) { setMsg({ type: 'bad', text: e.message }); }
  };
  return (
    <>
      <div className="aia-help">Give the AI a customer to talk to: it writes to them on WhatsApp within a minute, does the job you pick, and keeps following up until it is done. Your note tells it what you know.</div>
      <div className="aia-box">
        <div className="aia-grid">
          <label>Mobile<input className="aia-in" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="10-digit mobile" /></label>
          <label>Name<input className="aia-in" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="optional" /></label>
          <label>What should the AI do?
            <select className="aia-in" value={f.kind || (kinds[0] && kinds[0].key) || ''} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              {kinds.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
            </select>
          </label>
        </div>
        <label className="aia-block">Note for the AI (what you know about them)
          <textarea className="aia-in" rows={3} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Called the office, has a 2BHK in Lawspet for rent, wants more calls" />
        </label>
        <button type="button" className="aia-btn primary" disabled={busy || f.phone.replace(/\D+/g, '').length < 10} onClick={send}>Ask the AI</button>
        <Note msg={msg} onClose={() => setMsg(null)} />
      </div>
      <div className="aia-wrap">
        <table className="aia-table">
          <thead><tr><th>When</th><th>Customer</th><th>Job</th><th>Note</th><th>Status</th><th>By</th><th /></tr></thead>
          <tbody>
            {d && d.rows.length === 0 && <tr><td colSpan={7} className="aia-mini">No requests yet.</td></tr>}
            {d && d.rows.map((r) => (
              <tr key={r.id}>
                <td className="aia-nowrap aia-mini">{when(r.at)}</td>
                <td><b>{r.name || '—'}</b><div className="aia-mini">{phoneOf(r.phone)}</div></td>
                <td>{kindLabel(r.kind)}</td>
                <td style={{ maxWidth: 300 }}>{r.note}</td>
                <td><span className={'aia-pill ' + (r.status === 'queued' ? 'wait' : r.status === 'started' ? 'on' : 'off')}>{r.status}</span>{r.result && <div className="aia-mini">{r.result}</div>}</td>
                <td className="aia-mini">{r.by}</td>
                <td>{r.status === 'queued' && <button type="button" className="aia-btn sm" onClick={() => cancel(r.id)}>Cancel</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ── AI Training ────────────────────────────────────────────────────────────

const EMPTY_LESSON = { id: '', kind: 'rule', situation: '', reply: '', active: true, brand: '' };

function Training({ call, brand, canEditGlobal }) {
  const [rows, setRows] = useState(null);
  const [f, setF] = useState(EMPTY_LESSON);
  const [msg, setMsg] = useState(null);
  const [said, setSaid] = useState('');
  const [tryPhone, setTryPhone] = useState('');
  const [hist, setHist] = useState([]);
  const [trying, setTrying] = useState(false);
  const load = useCallback(async () => {
    try { const d = await call('get', '/lessons', { params: { brand } }); setRows(d.rows || []); }
    catch (e) { setMsg({ type: 'bad', text: e.message }); }
  }, [call, brand]);
  useEffect(() => { load(); setHist([]); }, [load]);
  const save = async () => {
    setMsg(null);
    try { await call('post', '/lessons', { params: { brand }, body: f }); setF(EMPTY_LESSON); setMsg({ type: 'ok', text: 'Saved - the AI uses it from its next message.' }); load(); }
    catch (e) { setMsg({ type: 'bad', text: e.message }); }
  };
  const del = async (id) => {
    if (!window.confirm('Delete this lesson?')) return;
    try { await call('delete', '/lessons/' + id, { params: { brand } }); load(); }
    catch (e) { setMsg({ type: 'bad', text: e.message }); }
  };
  const toggle = async (r) => {
    try { await call('post', '/lessons', { params: { brand }, body: { ...r, active: !r.active } }); load(); }
    catch (e) { setMsg({ type: 'bad', text: e.message }); }
  };
  const tryIt = async () => {
    const text = said.trim();
    if (!text) return;
    setTrying(true);
    try {
      const r = await call('post', '/preview', { params: { brand }, body: { said: text, history: hist, phone: tryPhone } });
      const next = [...hist, { who: 'customer', text }];
      if (r.ok || r.reply) next.push({ who: 'ai', text: r.reply, cost: r.costUsd });
      else next.push({ who: 'err', text: r.why || 'No answer.' });
      setHist(next); setSaid('');
    } catch (e) { setHist([...hist, { who: 'customer', text }, { who: 'err', text: e.message }]); setSaid(''); }
    setTrying(false);
  };
  return (
    <div className="aia-two">
      <div>
        <div className="aia-help">Teach the AI: a <b>rule</b> is something it must always do or never do; an <b>example</b> is "when a customer says this, answer like this". Lessons apply to every chat from the next message.</div>
        <div className="aia-box">
          <div className="aia-row wrap">
            <label className="aia-radio"><input type="radio" checked={f.kind === 'rule'} onChange={() => setF({ ...f, kind: 'rule' })} /> Rule</label>
            <label className="aia-radio"><input type="radio" checked={f.kind === 'example'} onChange={() => setF({ ...f, kind: 'example' })} /> Example</label>
            {canEditGlobal && (
              <label className="aia-radio"><input type="checkbox" checked={f.brand === 'all'} onChange={(e) => setF({ ...f, brand: e.target.checked ? 'all' : '' })} /> For all 3 businesses</label>
            )}
            <label className="aia-radio"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> On</label>
          </div>
          <label className="aia-block">{f.kind === 'example' ? 'When the customer says…' : 'When (optional)'}
            <input className="aia-in" value={f.situation} onChange={(e) => setF({ ...f, situation: e.target.value })} placeholder={f.kind === 'example' ? 'e.g. Is there any discount?' : 'e.g. They ask about the office address'} />
          </label>
          <label className="aia-block">{f.kind === 'example' ? '…the AI answers like this' : 'The rule'}
            <textarea className="aia-in" rows={3} value={f.reply} onChange={(e) => setF({ ...f, reply: e.target.value })} />
          </label>
          <div className="aia-row">
            <button type="button" className="aia-btn primary" disabled={!f.reply.trim()} onClick={save}>{f.id ? 'Save changes' : 'Add lesson'}</button>
            {f.id && <button type="button" className="aia-btn" onClick={() => setF(EMPTY_LESSON)}>Cancel</button>}
          </div>
          <Note msg={msg} onClose={() => setMsg(null)} />
        </div>
        {rows && rows.length === 0 && <div className="aia-mini">No lessons yet.</div>}
        {rows && rows.map((r) => (
          <div key={r.id} className={'aia-lesson' + (r.active ? '' : ' dim')}>
            <div className="aia-row between">
              <span><span className="aia-pill">{r.kind}</span>{r.brand === 'all' && <span className="aia-pill on">all 3</span>}{!r.active && <span className="aia-pill off">off</span>}</span>
              <span className="aia-row">
                <button type="button" className="aia-btn sm" onClick={() => toggle(r)}>{r.active ? 'Turn off' : 'Turn on'}</button>
                <button type="button" className="aia-btn sm" onClick={() => setF({ id: r.id, kind: r.kind, situation: r.situation || '', reply: r.reply, active: r.active, brand: r.brand === 'all' ? 'all' : '' })}>Edit</button>
                <button type="button" className="aia-btn sm danger" onClick={() => del(r.id)}>Delete</button>
              </span>
            </div>
            {r.situation && <div className="aia-mini">{r.kind === 'example' ? 'Customer: ' : 'When: '}{r.situation}</div>}
            <div>{r.reply}</div>
            <div className="aia-mini">{r.createdBy} · {when(r.updatedAt)}</div>
          </div>
        ))}
      </div>
      <div>
        <div className="aia-box">
          <div className="aia-row between"><b>Try it</b><button type="button" className="aia-btn sm" onClick={() => setHist([])}>Clear</button></div>
          <div className="aia-mini" style={{ marginBottom: 6 }}>Type what a customer would say and see how the AI answers. Nothing is sent to anyone.</div>
          <input className="aia-in" value={tryPhone} onChange={(e) => setTryPhone(e.target.value)} placeholder="Optional: a real customer's mobile (uses their details)" />
          <div className="aia-chat try">
            {hist.length === 0 && <div className="aia-mini">Say something like “how much does it cost?”</div>}
            {hist.map((h, i) => (
              <div key={i} className={'aia-msg ' + (h.who === 'ai' ? 'assistant' : h.who === 'err' ? 'error' : 'user')}>
                <div className="aia-bub">{h.text}</div>
                {h.cost !== undefined && <div className="aia-mini">{usd(h.cost)}</div>}
              </div>
            ))}
          </div>
          <div className="aia-row">
            <input className="aia-in aia-grow" value={said} onChange={(e) => setSaid(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') tryIt(); }} placeholder="Customer says…" />
            <button type="button" className="aia-btn primary" disabled={trying || !said.trim()} onClick={tryIt}>{trying ? '…' : 'Send'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Settings ───────────────────────────────────────────────────────────────

function Settings({ call, brand, ov, reloadOv }) {
  const s = (ov && ov.settings) || {};
  const [f, setF] = useState(s);
  const [msg, setMsg] = useState(null);
  useEffect(() => { setF((ov && ov.settings) || {}); }, [ov]);
  const save = async () => {
    setMsg(null);
    try { await call('put', '/settings', { params: { brand }, body: f }); setMsg({ type: 'ok', text: 'Saved.' }); reloadOv(); }
    catch (e) { setMsg({ type: 'bad', text: e.message }); }
  };
  if (!ov) return <div className="aia-mini">Loading…</div>;
  const g = ov.canEditGlobal;
  return (
    <div className="aia-box" style={{ maxWidth: 760 }}>
      <b>Who does the AI talk to? ({ov.name})</b>
      <div className="aia-modes">
        {[
          ['off', 'Off', 'The AI talks to nobody. The WhatsApp bot works as before.'],
          ['pilot', 'Pilot', 'Only the test numbers below. Use this to check it first.'],
          ['leads', 'All WhatsApp leads', 'Everyone who registers on WhatsApp, until they pay or say stop - plus the numbers you give it in My Assistance.'],
        ].map(([k, l, h]) => (
          <label key={k} className={'aia-mode' + (f.mode === k ? ' on' : '')}>
            <input type="radio" checked={f.mode === k} onChange={() => setF({ ...f, mode: k })} />
            <b>{l}</b><div className="aia-mini">{h}</div>
          </label>
        ))}
      </div>
      <label className="aia-block">Test numbers (Pilot)
        <input className="aia-in" value={f.pilot || ''} onChange={(e) => setF({ ...f, pilot: e.target.value })} placeholder="98765 43210, 91234 56789" />
      </label>
      <label className="aia-block">Status template ID (to reach people after WhatsApp's 24-hour window)
        <input className="aia-in" value={f.statusTemplateId || ''} onChange={(e) => setF({ ...f, statusTemplateId: e.target.value })} placeholder="an approved UTILITY template: {{1}} account, {{2}} status, {{3}} date" />
      </label>
      {g && (
        <>
          <hr />
          <b>For all three businesses</b>
          <div className="aia-grid">
            <label>AI model<input className="aia-in" value={f.model || ''} onChange={(e) => setF({ ...f, model: e.target.value })} /></label>
            <label>Daily spend cap (USD)<input className="aia-in" type="number" step="0.5" value={f.dailyUsd ?? ''} onChange={(e) => setF({ ...f, dailyUsd: e.target.value })} /></label>
            <label>New WhatsApp leads a day (each business)<input className="aia-in" type="number" value={f.leadsPerDay ?? ''} onChange={(e) => setF({ ...f, leadsPerDay: e.target.value })} /></label>
            <label>Templates a day<input className="aia-in" type="number" value={f.templatesPerDay ?? ''} onChange={(e) => setF({ ...f, templatesPerDay: e.target.value })} /></label>
          </div>
          <label className="aia-radio"><input type="checkbox" checked={!!f.followups} onChange={(e) => setF({ ...f, followups: e.target.checked })} /> Follow up with people who go quiet (days 1, 2, 4, 7, then every 3 days)</label>
        </>
      )}
      <div className="aia-row" style={{ marginTop: 12 }}>
        <button type="button" className="aia-btn primary" onClick={save}>Save</button>
      </div>
      <Note msg={msg} onClose={() => setMsg(null)} />
      <div className="aia-mini" style={{ marginTop: 10 }}>
        Spent today: {usd(ov.today && ov.today.costUsd)} on {ov.name}, {usd(ov.today && ov.today.allBusinessesUsd)} for all three
        {ov.settings && ov.settings.dailyUsd !== undefined ? ' (cap ' + usd(ov.settings.dailyUsd) + ')' : ''}.
        {ov.openaiBudgetOk === false && ' The weekly OpenAI budget is used up - the AI waits until next week.'}
      </div>
    </div>
  );
}

// ── The page ───────────────────────────────────────────────────────────────

export default function AiAgentPanel({ call, brands, title = 'WhatsApp AI Agent' }) {
  const list = useMemo(() => (brands && brands.length ? brands : [{ key: 'rent', label: 'Rent Pondy' }]), [brands]);
  const [brand, setBrand] = useState(list[0].key);
  const [tab, setTab] = useState('leads');
  const [ov, setOv] = useState(null);
  const [err, setErr] = useState('');
  const reloadOv = useCallback(async () => {
    try { setOv(await call('get', '/overview', { params: { brand } })); setErr(''); }
    catch (e) { setErr(e.message); }
  }, [call, brand]);
  useEffect(() => { setOv(null); reloadOv(); }, [reloadOv]);
  const mode = ov && ov.settings ? ov.settings.mode : '';
  return (
    <div className="aia-page">
      <div className="aia-head">
        <div>
          <h2>{title}</h2>
          <div className="aia-mini">The AI talks to customers on WhatsApp like a salesperson: answers questions, sends forms, plans and matches, and follows up until they pay.</div>
        </div>
        {list.length > 1 && (
          <div className="aia-row">
            {list.map((b) => <button key={b.key} type="button" className={'aia-btn' + (brand === b.key ? ' on' : '')} onClick={() => setBrand(b.key)}>{b.label}</button>)}
          </div>
        )}
      </div>
      {err && <Note msg={{ type: 'bad', text: 'Could not reach the server: ' + err }} />}
      {ov && (
        <div className={'aia-banner ' + (mode === 'off' ? 'warn' : !ov.ready ? 'bad' : 'ok')}>
          {!ov.ready ? 'The AI is not set up on the server (OpenAI key missing).'
            : mode === 'off' ? 'The AI is OFF for ' + ov.name + '. Turn it on in Settings (Pilot first).'
              : mode === 'pilot' ? 'PILOT: the AI talks only to the test numbers (' + (ov.settings.pilot || 'none yet') + ').'
                : 'ON: the AI talks to every WhatsApp lead of ' + ov.name + '.'}
        </div>
      )}
      <div className="aia-tabs">
        {TABS.map((t) => <button key={t.key} type="button" className={'aia-tab' + (tab === t.key ? ' on' : '')} onClick={() => setTab(t.key)}>{t.label}</button>)}
      </div>
      {tab === 'leads' && <Leads key={brand} call={call} brand={brand} ov={ov} reloadOv={reloadOv} />}
      {tab === 'assist' && <Assist key={brand} call={call} brand={brand} />}
      {tab === 'training' && <Training key={brand} call={call} brand={brand} canEditGlobal={!!(ov && ov.canEditGlobal)} />}
      {tab === 'settings' && <Settings key={brand} call={call} brand={brand} ov={ov} reloadOv={reloadOv} />}
    </div>
  );
}

// Communication > YouTube — connect the channel, see its videos and stats,
// read and moderate comments; plus the Auto-publish engine (Shorts + evening
// round-up), Facebook / Instagram reposting, manual upload and Live.
// Admin-only; all calls go through ytApi (/yt, /auto, /meta, /social, /live).

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Spinner, Form, Modal } from 'react-bootstrap';
import { ytGet, ytPost, autoGet, autoPost, autoUpload, metaGet, metaPost, socialGet, socialPost, liveGet, livePost } from './ytApi';

const card = { background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 16, marginBottom: 16 };
const fmtNum = (n) => (Number(n) || 0).toLocaleString('en-IN');
const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const statusColor = (s) => (s === 'done' ? '#16a34a' : s === 'failed' ? '#dc2626' : s === 'skip' ? '#94a3b8' : '#64748b');

export default function Youtube() {
  const [cfg, setCfg] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState(null); // { type, text }

  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);

  const [videos, setVideos] = useState([]);
  const [vNext, setVNext] = useState('');
  const [vLoading, setVLoading] = useState(false);

  const [cmVideo, setCmVideo] = useState(null);
  const [threads, setThreads] = useState([]);
  const [cmNext, setCmNext] = useState('');
  const [cmLoading, setCmLoading] = useState(false);
  const [replyText, setReplyText] = useState({});

  const [tab, setTab] = useState('manual');
  const [auto, setAuto] = useState(null);
  const [autoForm, setAutoForm] = useState(null);
  const [autoSaving, setAutoSaving] = useState(false);
  const [autoBusy, setAutoBusy] = useState('');
  const [preview, setPreview] = useState(null);
  const [eveningPreview, setEveningPreview] = useState(null);
  const [runRes, setRunRes] = useState(null);
  const [log, setLog] = useState([]);

  // Facebook / Instagram repost
  const [metaInfo, setMetaInfo] = useState(null);
  const [metaForm, setMetaForm] = useState({ appId: '', appSecret: '', wantPageId: '', wantIgId: '' });
  const [metaRedirect, setMetaRedirect] = useState('');
  const [metaBusy, setMetaBusy] = useState('');
  const [posts, setPosts] = useState([]);

  // Upload my own video + Queue
  const [upFile, setUpFile] = useState(null);
  const [upForm, setUpForm] = useState({ title: '', description: '', privacy: 'public', asReel: false });
  const [upBusy, setUpBusy] = useState(false);
  const [upPct, setUpPct] = useState(0);
  const [queue, setQueue] = useState([]);

  // YouTube Live + Facebook Live
  const [liveInfo, setLiveInfo] = useState(null);
  const [liveForm, setLiveForm] = useState({ title: '', description: '', fbMirror: false });
  const [liveBusy, setLiveBusy] = useState('');

  const loadCfg = useCallback(async () => {
    try { const c = await ytGet('/config'); setCfg(c); setErr(''); return c; }
    catch (e) { setErr(e.message); return null; }
  }, []);

  const loadVideos = useCallback(async (pageToken) => {
    setVLoading(true);
    try {
      const d = await ytGet('/videos', pageToken ? { pageToken } : undefined);
      setVideos((prev) => (pageToken ? [...prev, ...d.videos] : d.videos));
      setVNext(d.nextPageToken || '');
    } catch (e) { setMsg({ type: 'danger', text: e.message }); }
    finally { setVLoading(false); }
  }, []);

  const loadAuto = useCallback(async () => {
    try { const r = await autoGet('/config'); setAuto(r.auto); setAutoForm(r.auto); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
  }, []);

  const loadMeta = useCallback(async () => {
    try {
      const r = await metaGet('/status');
      setMetaInfo(r.meta); setMetaRedirect(r.redirectUri || '');
      setMetaForm((f) => ({ ...f, appId: r.meta.appId || '', wantPageId: r.meta.wantPageId || '', wantIgId: r.meta.wantIgId || '' }));
    } catch (e) { setMsg({ type: 'danger', text: e.message }); }
  }, []);

  const loadPosts = useCallback(async () => {
    try { const r = await socialGet('/recent', { n: 40 }); setPosts(r.items || []); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
  }, []);

  const loadQueue = useCallback(async () => {
    try { const r = await autoGet('/log', { n: 50 }); setQueue(r.items || []); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
  }, []);

  const loadLive = useCallback(async () => {
    try { const r = await liveGet('/status'); setLiveInfo(r.live); setLiveForm((f) => ({ ...f, fbMirror: !!r.live.fbMirror })); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
  }, []);

  useEffect(() => {
    (async () => {
      const c = await loadCfg();
      // Flags the OAuth callbacks append when they redirect back here.
      const q = new URLSearchParams(window.location.search);
      if (q.get('yt') === 'connected') setMsg({ type: 'success', text: 'YouTube channel connected ✓' });
      else if (q.get('yt') === 'error') setMsg({ type: 'danger', text: 'Connect failed: ' + (q.get('msg') || '') });
      if (q.get('fb') === 'connected') { setMsg({ type: 'success', text: 'Facebook / Instagram connected ✓' }); setTab('social'); }
      else if (q.get('fb') === 'error') { setMsg({ type: 'danger', text: 'Facebook connect failed: ' + (q.get('msg') || '') }); setTab('social'); }
      if (q.get('yt') || q.get('fb')) {
        q.delete('yt'); q.delete('fb'); q.delete('msg');
        window.history.replaceState({}, '', window.location.pathname + (q.toString() ? '?' + q.toString() : ''));
      }
      if (c && c.connected) loadVideos();
    })();
  }, [loadCfg, loadVideos]);

  useEffect(() => { if (tab === 'auto' && !auto) loadAuto(); }, [tab, auto, loadAuto]);
  useEffect(() => { if (tab === 'social' && !metaInfo) { loadMeta(); loadPosts(); } }, [tab, metaInfo, loadMeta, loadPosts]);
  useEffect(() => { if (tab === 'upload') loadQueue(); }, [tab, loadQueue]);
  useEffect(() => { if (tab === 'live' && !liveInfo) loadLive(); }, [tab, liveInfo, loadLive]);
  // While a broadcast is on air, refresh status every 20s.
  useEffect(() => {
    if (tab !== 'live' || !liveInfo || !liveInfo.isLive) return undefined;
    const t = setInterval(loadLive, 20000);
    return () => clearInterval(t);
  }, [tab, liveInfo, loadLive]);

  async function saveKeys() {
    setSaving(true);
    try {
      await ytPost('/settings', { clientId: clientId.trim(), clientSecret: clientSecret.trim() });
      setClientSecret('');
      setMsg({ type: 'success', text: 'Saved. Now click "Connect your channel".' });
      await loadCfg();
    } catch (e) { setMsg({ type: 'danger', text: e.message }); }
    finally { setSaving(false); }
  }

  async function connect() {
    setBusy(true);
    try { const r = await ytGet('/auth-url', { return: window.location.href }); window.location.href = r.url; }
    catch (e) { setMsg({ type: 'danger', text: e.message }); setBusy(false); }
  }

  async function disconnect() {
    if (!window.confirm('Disconnect this YouTube channel? You can reconnect anytime.')) return;
    setBusy(true);
    try { await ytPost('/disconnect', {}); setVideos([]); setVNext(''); await loadCfg(); setMsg({ type: 'info', text: 'Disconnected.' }); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
    finally { setBusy(false); }
  }

  async function refreshChannel() {
    setBusy(true);
    try { await ytPost('/refresh-channel', {}); await loadCfg(); loadVideos(); setMsg({ type: 'success', text: 'Channel stats refreshed.' }); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
    finally { setBusy(false); }
  }

  const loadComments = useCallback(async (videoId, pageToken) => {
    setCmLoading(true);
    try {
      const d = await ytGet('/comments', { videoId, ...(pageToken ? { pageToken } : {}) });
      setThreads((prev) => (pageToken ? [...prev, ...d.threads] : d.threads));
      setCmNext(d.nextPageToken || '');
    } catch (e) { setMsg({ type: 'danger', text: e.message }); }
    finally { setCmLoading(false); }
  }, []);

  function openComments(v) {
    setCmVideo(v); setThreads([]); setCmNext(''); setReplyText({});
    loadComments(v.id);
  }

  async function sendReply(parentId) {
    const text = (replyText[parentId] || '').trim();
    if (!text) return;
    try {
      await ytPost('/comment/reply', { parentId, text });
      setReplyText((s) => ({ ...s, [parentId]: '' }));
      setMsg({ type: 'success', text: 'Reply posted ✓' });
      if (cmVideo) loadComments(cmVideo.id);
    } catch (e) { setMsg({ type: 'danger', text: e.message }); }
  }

  async function hideComment(id) {
    if (!window.confirm('Hide this comment from your video? (reversible in YouTube Studio)')) return;
    try { await ytPost('/comment/hide', { commentId: id }); setMsg({ type: 'success', text: 'Comment hidden.' }); if (cmVideo) loadComments(cmVideo.id); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
  }

  // ── Auto-publish handlers ──
  const setF = (k, v) => setAutoForm((s) => ({ ...s, [k]: v }));
  async function saveAuto() {
    setAutoSaving(true);
    try { const r = await autoPost('/settings', autoForm); setAuto(r.auto); setAutoForm(r.auto); setMsg({ type: 'success', text: 'Settings saved ✓' }); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
    finally { setAutoSaving(false); }
  }
  async function doPreview() {
    setAutoBusy('preview'); setPreview(null);
    try { const r = await autoPost('/preview', { cards: autoForm.cardsPerShort, voice: !!autoForm.voiceOn, music: !!autoForm.musicOn }); setPreview(r); setMsg({ type: 'success', text: 'Preview built (' + r.cards + ' properties) — nothing uploaded.' }); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
    finally { setAutoBusy(''); }
  }
  async function doEveningPreview() {
    setAutoBusy('evening'); setEveningPreview(null);
    try { const r = await autoPost('/evening-preview', { cards: 0, voice: !!autoForm.voiceOn, music: !!autoForm.musicOn }); setEveningPreview(r); setMsg({ type: 'success', text: 'Evening round-up built (' + r.cards + ' properties) — nothing uploaded.' }); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
    finally { setAutoBusy(''); }
  }
  async function doRunOnce() {
    if (!window.confirm('Run one cycle now?\n\nIf Auto-publish + Shorts are ON and the channel is connected, this will BUILD AND UPLOAD one Short to YouTube right now.')) return;
    setAutoBusy('run'); setRunRes(null);
    try { const r = await autoPost('/run-once', {}); setRunRes(r.result); await loadAuto(); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
    finally { setAutoBusy(''); }
  }
  async function loadLog() {
    try { const r = await autoGet('/log', { n: 30 }); setLog(r.items || []); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
  }

  // ── Facebook / Instagram handlers ──
  const setM = (k, v) => setMetaForm((s) => ({ ...s, [k]: v }));
  async function saveMeta() {
    setMetaBusy('save');
    try {
      const body = { appId: metaForm.appId.trim(), wantPageId: metaForm.wantPageId.trim(), wantIgId: metaForm.wantIgId.trim() };
      if (metaForm.appSecret.trim()) body.appSecret = metaForm.appSecret.trim();
      const r = await metaPost('/settings', body);
      setMetaInfo(r.meta); setMetaForm((f) => ({ ...f, appSecret: '' }));
      setMsg({ type: 'success', text: 'Saved. Now click "Connect Facebook".' });
    } catch (e) { setMsg({ type: 'danger', text: e.message }); }
    finally { setMetaBusy(''); }
  }
  async function connectMeta() {
    setMetaBusy('connect');
    try { const r = await metaGet('/auth-url', { return: window.location.href }); window.location.href = r.url; }
    catch (e) { setMsg({ type: 'danger', text: e.message }); setMetaBusy(''); }
  }
  async function disconnectMeta() {
    if (!window.confirm('Disconnect Facebook & Instagram? Reposting stops until you connect again.')) return;
    setMetaBusy('disc');
    try { const r = await metaPost('/disconnect', {}); setMetaInfo(r.meta); setMsg({ type: 'info', text: 'Disconnected.' }); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
    finally { setMetaBusy(''); }
  }
  async function tickSocial() {
    setMetaBusy('tick');
    try { const r = await socialPost('/tick', {}); setPosts(r.items || []); setMsg({ type: 'success', text: 'Checked the repost queue.' }); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
    finally { setMetaBusy(''); }
  }

  // ── Upload my own video ──
  const setU = (k, v) => setUpForm((s) => ({ ...s, [k]: v }));
  async function doUpload(e) {
    e.preventDefault();
    if (!upFile) { setMsg({ type: 'danger', text: 'Choose a video file first.' }); return; }
    setUpBusy(true); setUpPct(0);
    try {
      const fd = new FormData();
      fd.append('video', upFile);
      fd.append('title', upForm.title);
      fd.append('description', upForm.description);
      fd.append('privacy', upForm.privacy);
      fd.append('asReel', upForm.asReel ? 'true' : 'false');
      const r = await autoUpload(fd, (ev) => { if (ev.total) setUpPct(Math.round((ev.loaded / ev.total) * 100)); });
      setMsg({ type: 'success', text: 'Uploaded to YouTube ✓ ' + (r.result && r.result.uploaded ? '(' + r.result.uploaded + ')' : '') });
      setUpFile(null); setUpForm({ title: '', description: '', privacy: 'public', asReel: false });
      loadQueue();
    } catch (x) { setMsg({ type: 'danger', text: x.message }); }
    finally { setUpBusy(false); setUpPct(0); }
  }

  // ── YouTube Live + Facebook Live ──
  async function saveLive(patch) {
    setLiveBusy('save');
    try { const r = await livePost('/settings', patch); setLiveInfo(r.live); if ('fbMirror' in patch) setLiveForm((f) => ({ ...f, fbMirror: !!patch.fbMirror })); setMsg({ type: 'success', text: 'Live settings saved ✓' }); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
    finally { setLiveBusy(''); }
  }
  async function goLive() {
    if (!window.confirm('Go live now?\n\nThis opens a PUBLIC live broadcast on your YouTube channel' + (liveForm.fbMirror ? ' and your Facebook Page' : '') + ' right away, looping the day\'s properties.')) return;
    setLiveBusy('start');
    try {
      const r = await livePost('/start', { title: liveForm.title, description: liveForm.description, fbMirror: liveForm.fbMirror });
      setLiveInfo(r.live);
      setMsg({ type: 'success', text: 'You are live ✓ ' + (r.result && r.result.watchUrl ? r.result.watchUrl : '') });
    } catch (e) { setMsg({ type: 'danger', text: e.message }); }
    finally { setLiveBusy(''); }
  }
  async function endLive() {
    if (!window.confirm('Stop the live broadcast now?')) return;
    setLiveBusy('stop');
    try { const r = await livePost('/stop', {}); setLiveInfo(r.live); setMsg({ type: 'info', text: 'Broadcast stopped.' }); }
    catch (e) { setMsg({ type: 'danger', text: e.message }); }
    finally { setLiveBusy(''); }
  }

  const connected = cfg && cfg.connected;
  const configured = cfg && cfg.configured;
  const ch = cfg && cfg.channel;

  return (
    <div style={{ padding: '18px 20px', maxWidth: 1100 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>▶️ YouTube</h2>
        {connected && (
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            <Button size="sm" variant="outline-secondary" disabled={busy} onClick={refreshChannel}>↻ Refresh</Button>
            <Button size="sm" variant="outline-danger" disabled={busy} onClick={disconnect}>Disconnect</Button>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 14, borderBottom: '1px solid #e5e7eb', paddingBottom: 10, flexWrap: 'wrap' }}>
        <Button size="sm" variant={tab === 'manual' ? 'primary' : 'outline-primary'} onClick={() => setTab('manual')}>Channel &amp; comments</Button>
        <Button size="sm" variant={tab === 'auto' ? 'primary' : 'outline-primary'} onClick={() => setTab('auto')}>⚡ Auto-publish</Button>
        <Button size="sm" variant={tab === 'social' ? 'primary' : 'outline-primary'} onClick={() => setTab('social')}>📣 Facebook &amp; Instagram</Button>
        <Button size="sm" variant={tab === 'upload' ? 'primary' : 'outline-primary'} onClick={() => setTab('upload')}>⬆️ Upload &amp; Queue</Button>
        <Button size="sm" variant={tab === 'live' ? 'primary' : 'outline-primary'} onClick={() => setTab('live')}>🔴 Live</Button>
      </div>

      {msg && <Alert variant={msg.type} dismissible onClose={() => setMsg(null)} style={{ fontSize: 13 }}>{msg.text}</Alert>}
      {err && <Alert variant="danger" style={{ fontSize: 13 }}>Could not reach the server: {err}</Alert>}
      {cfg && cfg.lastError ? <Alert variant="warning" style={{ fontSize: 13 }}>Last error from YouTube: {cfg.lastError}</Alert> : null}
      {!cfg && !err && <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Spinner size="sm" animation="border" /> Loading…</div>}

      {tab === 'manual' && (<>
      {/* Connection / settings */}
      {cfg && !connected && (
        <div style={card}>
          <h5 style={{ marginTop: 0 }}>Connect your YouTube channel</h5>
          <p style={{ fontSize: 13, color: '#64748b' }}>
            Paste the <b>Google OAuth Client ID &amp; Secret</b> from your Google Cloud project
            (with <b>YouTube Data API v3</b> enabled). Then click Connect and sign in with the Google account that owns the channel.
          </p>
          <div style={{ fontSize: 12, background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: 8, padding: '8px 10px', marginBottom: 12 }}>
            In Google Cloud → Credentials → your OAuth client, add this exact <b>Authorized redirect URI</b>:<br />
            <code style={{ userSelect: 'all' }}>{cfg.redirectUri}</code>
          </div>
          <Form.Group className="mb-2">
            <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>Client ID</Form.Label>
            <Form.Control size="sm" value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder={cfg.clientIdMask || 'xxxx.apps.googleusercontent.com'} />
          </Form.Group>
          <Form.Group className="mb-3">
            <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>
              Client Secret {configured && <span style={{ color: '#16a34a' }}>— saved (leave blank to keep)</span>}
            </Form.Label>
            <Form.Control size="sm" type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} placeholder="GOCSPX-…" />
          </Form.Group>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button size="sm" variant="primary" disabled={saving || !clientId.trim()} onClick={saveKeys}>{saving ? 'Saving…' : 'Save keys'}</Button>
            {configured && <Button size="sm" variant="success" disabled={busy} onClick={connect}>{busy ? 'Opening…' : 'Connect your channel →'}</Button>}
          </div>
        </div>
      )}

      {/* Channel header */}
      {connected && ch && (
        <div style={{ ...card, display: 'flex', gap: 16, alignItems: 'center' }}>
          {ch.thumb && <img src={ch.thumb} alt="" style={{ width: 64, height: 64, borderRadius: '50%' }} />}
          <div>
            <div style={{ fontWeight: 700, fontSize: 18 }}>
              {ch.title}{ch.customUrl && <span style={{ fontSize: 13, color: '#64748b', fontWeight: 400 }}> · {ch.customUrl}</span>}
            </div>
            <div style={{ display: 'flex', gap: 18, marginTop: 6, fontSize: 13 }}>
              <span><b>{fmtNum(ch.subscriberCount)}</b> subscribers</span>
              <span><b>{fmtNum(ch.videoCount)}</b> videos</span>
              <span><b>{fmtNum(ch.viewCount)}</b> views</span>
            </div>
          </div>
          {ch.id && <a href={'https://www.youtube.com/channel/' + ch.id} target="_blank" rel="noopener noreferrer" style={{ marginLeft: 'auto', fontSize: 13 }}>Open on YouTube ↗</a>}
        </div>
      )}

      {/* Videos */}
      {connected && (
        <div style={card}>
          <h5 style={{ marginTop: 0 }}>Videos</h5>
          {vLoading && !videos.length ? (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Spinner size="sm" animation="border" /> Loading videos…</div>
          ) : !videos.length ? (
            <div style={{ color: '#64748b', fontSize: 13 }}>No videos on this channel yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {videos.map((v) => (
                <div key={v.id} style={{ display: 'flex', gap: 12, alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
                  {v.thumb && <img src={v.thumb} alt="" style={{ width: 120, height: 68, objectFit: 'cover', borderRadius: 8, background: '#eee' }} />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{v.title}</div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 3 }}>
                      {fmtDate(v.publishedAt)} · {fmtNum(v.views)} views · {fmtNum(v.likes)} likes · {fmtNum(v.comments)} comments
                      {v.privacy && v.privacy !== 'public' ? ' · ' + v.privacy : ''}
                    </div>
                  </div>
                  <Button size="sm" variant="outline-primary" onClick={() => openComments(v)}>💬 Comments</Button>
                  <a href={v.url} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-outline-secondary">Watch ↗</a>
                </div>
              ))}
              {vNext && (
                <div><Button size="sm" variant="outline-secondary" disabled={vLoading} onClick={() => loadVideos(vNext)}>{vLoading ? 'Loading…' : 'Load more'}</Button></div>
              )}
            </div>
          )}
        </div>
      )}

      </>)}

      {/* Auto-publish tab */}
      {tab === 'auto' && (
        !autoForm ? (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Spinner size="sm" animation="border" /> Loading…</div>
        ) : (
          <>
            {!auto.connected && (
              <Alert variant="warning" style={{ fontSize: 13 }}>
                Connect your channel in the <b>Channel &amp; comments</b> tab first. Auto-publish also needs upload permission — if you connected before this feature was added, <b>Disconnect and Connect again</b> to grant it.
              </Alert>
            )}

            <div style={card}>
              <h5 style={{ marginTop: 0 }}>⚡ Auto-publish — status</h5>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, fontSize: 13 }}>
                <span>Channel: <b style={{ color: auto.connected ? '#16a34a' : '#dc2626' }}>{auto.connected ? 'connected' : 'not connected'}</b></span>
                <span>Master: <b>{auto.autoOn ? 'ON' : 'OFF'}</b></span>
                <span>Shorts: <b>{auto.shortsOn ? 'ON' : 'OFF'}</b></span>
                <span>Evening: <b>{auto.eveningOn ? 'ON' : 'OFF'}</b></span>
                <span>Facebook: <b>{auto.fbOn ? 'ON' : 'OFF'}</b></span>
                <span>Instagram: <b>{auto.igOn ? 'ON' : 'OFF'}</b></span>
                <span>Uploaded today: <b>{auto.uploadedToday}</b></span>
                <span>Fresh pool: <b>{auto.poolFresh}</b> properties</span>
                {auto.lastUploadAt && <span>Last upload: {fmtDate(auto.lastUploadAt)}</span>}
              </div>
              {auto.lastError ? <div style={{ color: '#b45309', fontSize: 12, marginTop: 8 }}>Last error: {auto.lastError}</div> : null}
              {auto.quotaParkedTill && new Date(auto.quotaParkedTill) > new Date() ? <div style={{ color: '#b45309', fontSize: 12, marginTop: 4 }}>Quota parked until {new Date(auto.quotaParkedTill).toLocaleString('en-IN')}</div> : null}
            </div>

            <div style={card}>
              <h5 style={{ marginTop: 0 }}>Switches</h5>
              <p style={{ fontSize: 12, color: '#64748b', marginTop: -4 }}>Nothing posts unless <b>Master</b> is ON together with the feature's own switch. Start small.</p>
              <Form.Check type="switch" id="autoOn" label="Master — allow automatic uploads" checked={!!autoForm.autoOn} onChange={(e) => setF('autoOn', e.target.checked)} />
              <Form.Check type="switch" id="shortsOn" label="Shorts — post vertical Shorts from property listings" checked={!!autoForm.shortsOn} onChange={(e) => setF('shortsOn', e.target.checked)} className="mt-2" />
              <Form.Check type="switch" id="eveningOn" label="Evening round-up — one wide (16:9) video of the day's properties, posted each evening" checked={!!autoForm.eveningOn} onChange={(e) => setF('eveningOn', e.target.checked)} className="mt-2" />
              <div style={{ display: 'flex', gap: 20, marginTop: 12, flexWrap: 'wrap' }}>
                <Form.Group>
                  <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>Shorts per day</Form.Label>
                  <Form.Select size="sm" style={{ width: 90 }} value={autoForm.shortsPerDay} onChange={(e) => setF('shortsPerDay', +e.target.value)}>
                    {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
                  </Form.Select>
                </Form.Group>
                <Form.Group>
                  <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>Properties per Short</Form.Label>
                  <Form.Select size="sm" style={{ width: 90 }} value={autoForm.cardsPerShort} onChange={(e) => setF('cardsPerShort', +e.target.value)}>
                    {[3, 4, 5, 6, 7, 8, 9].map((n) => <option key={n} value={n}>{n}</option>)}
                  </Form.Select>
                </Form.Group>
                <Form.Group style={{ flex: 1, minWidth: 220 }}>
                  <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>Office call / WhatsApp number (shown on video)</Form.Label>
                  <Form.Control size="sm" value={autoForm.officePhone || ''} onChange={(e) => setF('officePhone', e.target.value)} />
                </Form.Group>
              </div>
              <div style={{ display: 'flex', gap: 24, marginTop: 14, flexWrap: 'wrap' }}>
                <Form.Check type="switch" id="voiceOn" label="Voice-over (AI narration — small cost per video)" checked={!!autoForm.voiceOn} onChange={(e) => setF('voiceOn', e.target.checked)} />
                <Form.Check type="switch" id="musicOn" label="Background music" checked={!!autoForm.musicOn} onChange={(e) => setF('musicOn', e.target.checked)} />
              </div>
              <div style={{ marginTop: 10, fontSize: 12, color: '#64748b' }}>The evening round-up posts once a day after 7&nbsp;PM IST when Master + Evening are ON.</div>

              <div style={{ marginTop: 14, borderTop: '1px solid #f1f5f9', paddingTop: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Also repost each video to social (connect accounts in the <b>📣 Facebook &amp; Instagram</b> tab)</div>
                <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
                  <Form.Check type="switch" id="fbOn" label="Facebook — Reel (Shorts) + video (evening)" checked={!!autoForm.fbOn} onChange={(e) => setF('fbOn', e.target.checked)} />
                  <Form.Check type="switch" id="igOn" label="Instagram — Reel (Shorts only)" checked={!!autoForm.igOn} onChange={(e) => setF('igOn', e.target.checked)} />
                </div>
              </div>

              <div style={{ marginTop: 12, fontSize: 12, color: '#94a3b8' }}>YouTube Live &amp; Facebook Live are in the <b>🔴 Live</b> tab.</div>
              <Button size="sm" variant="primary" className="mt-3" disabled={autoSaving} onClick={saveAuto}>{autoSaving ? 'Saving…' : 'Save switches'}</Button>
            </div>

            <div style={card}>
              <h5 style={{ marginTop: 0 }}>Try it</h5>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <Button size="sm" variant="outline-success" disabled={autoBusy === 'preview'} onClick={doPreview}>{autoBusy === 'preview' ? 'Building…' : '🎬 Build Short preview (no upload)'}</Button>
                <Button size="sm" variant="outline-success" disabled={autoBusy === 'evening'} onClick={doEveningPreview}>{autoBusy === 'evening' ? 'Building…' : '🌆 Build evening preview (no upload)'}</Button>
                <Button size="sm" variant="outline-danger" disabled={autoBusy === 'run'} onClick={doRunOnce}>{autoBusy === 'run' ? 'Running…' : '▶️ Run once now'}</Button>
                <Button size="sm" variant="outline-secondary" onClick={loadLog}>Show recent log</Button>
              </div>
              {preview && (
                <div style={{ marginTop: 12, fontSize: 13 }}>
                  Short built from {preview.cards} properties — nothing uploaded:
                  <div style={{ display: 'flex', gap: 12, marginTop: 6, alignItems: 'flex-start' }}>
                    {preview.thumbUrl && <img src={preview.thumbUrl} alt="" style={{ width: 90, borderRadius: 8, border: '1px solid #e5e7eb' }} />}
                    <video src={preview.videoUrl} controls style={{ width: 240, borderRadius: 8, background: '#000' }} />
                  </div>
                  <a href={preview.videoUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12 }}>Open video ↗</a>
                </div>
              )}
              {eveningPreview && (
                <div style={{ marginTop: 12, fontSize: 13 }}>
                  Evening round-up built from {eveningPreview.cards} properties — nothing uploaded:
                  <div style={{ display: 'flex', gap: 12, marginTop: 6, alignItems: 'flex-start' }}>
                    {eveningPreview.thumbUrl && <img src={eveningPreview.thumbUrl} alt="" style={{ width: 160, borderRadius: 8, border: '1px solid #e5e7eb' }} />}
                    <video src={eveningPreview.videoUrl} controls style={{ width: 420, maxWidth: '100%', borderRadius: 8, background: '#000' }} />
                  </div>
                  <a href={eveningPreview.videoUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12 }}>Open video ↗</a>
                </div>
              )}
              {runRes && <div style={{ marginTop: 10, fontSize: 12, color: '#475569' }}>Result: <code>{JSON.stringify(runRes)}</code></div>}
              {log.length > 0 && (
                <div style={{ marginTop: 12, overflowX: 'auto' }}>
                  <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                    <thead><tr style={{ textAlign: 'left', color: '#64748b' }}><th>When</th><th>Kind</th><th>Properties</th><th>Status</th><th>Video</th></tr></thead>
                    <tbody>
                      {log.map((r) => (
                        <tr key={r._id} style={{ borderTop: '1px solid #f1f5f9' }}>
                          <td>{fmtDate(r.createdAt)}</td><td>{r.kind}</td>
                          <td>{(r.ppcIds || []).map((x) => '#' + x).join(' ')}</td>
                          <td style={{ color: r.status === 'uploaded' ? '#16a34a' : r.status === 'failed' ? '#dc2626' : '#64748b' }}>{r.status}{r.error ? ' — ' + r.error : ''}</td>
                          <td>{r.youtubeId ? <a href={'https://youtu.be/' + r.youtubeId} target="_blank" rel="noopener noreferrer">watch ↗</a> : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )
      )}

      {/* Facebook & Instagram tab */}
      {tab === 'social' && (
        !metaInfo ? (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Spinner size="sm" animation="border" /> Loading…</div>
        ) : (
          <>
            <div style={card}>
              <h5 style={{ marginTop: 0 }}>📣 Facebook &amp; Instagram — connection</h5>
              {metaInfo.connected ? (
                <>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, fontSize: 13 }}>
                    <span>Page: <b>{metaInfo.pageName || metaInfo.pageId}</b></span>
                    {metaInfo.igId ? <span>Instagram: <b>@{metaInfo.igName || metaInfo.igId}</b></span> : <span style={{ color: '#94a3b8' }}>Instagram: not linked</span>}
                    <span>Post to Facebook: <b style={{ color: metaInfo.canFb ? '#16a34a' : '#dc2626' }}>{metaInfo.canFb ? 'allowed' : 'no permission'}</b></span>
                    <span>Post to Instagram: <b style={{ color: metaInfo.canIg ? '#16a34a' : '#dc2626' }}>{metaInfo.canIg ? 'allowed' : 'no permission'}</b></span>
                    {metaInfo.daysLeft != null && <span style={{ color: metaInfo.warn ? '#b45309' : undefined }}>Login valid: <b>{metaInfo.daysLeft}</b> days</span>}
                  </div>
                  {metaInfo.warn && <Alert variant="warning" style={{ fontSize: 12, marginTop: 10 }}>This Facebook login expires soon — click Reconnect to extend it, or reposting will stop.</Alert>}
                  {metaInfo.missing && metaInfo.missing.length > 0 && <div style={{ color: '#b45309', fontSize: 12, marginTop: 8 }}>Missing permissions: {metaInfo.missing.join(', ')} — Reconnect and accept all to fix.</div>}
                  {metaInfo.lastError && <div style={{ color: '#b45309', fontSize: 12, marginTop: 8 }}>Last error: {metaInfo.lastError}</div>}
                  <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                    <Button size="sm" variant="outline-primary" disabled={metaBusy === 'connect'} onClick={connectMeta}>{metaBusy === 'connect' ? 'Opening…' : 'Reconnect / refresh login'}</Button>
                    <Button size="sm" variant="outline-danger" disabled={metaBusy === 'disc'} onClick={disconnectMeta}>Disconnect</Button>
                  </div>
                </>
              ) : (
                <>
                  <p style={{ fontSize: 13, color: '#64748b' }}>
                    Repost every video to a Facebook Page (and an Instagram business account linked to it). Create a <b>Meta app</b> with Facebook Login, paste its App ID &amp; Secret, type the <b>Page id</b> (and Instagram id if you want Reels), then connect.
                  </p>
                  <div style={{ fontSize: 12, background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: 8, padding: '8px 10px', marginBottom: 12 }}>
                    In your Meta app → Facebook Login → Settings, add this exact <b>Valid OAuth Redirect URI</b>:<br />
                    <code style={{ userSelect: 'all' }}>{metaRedirect}</code>
                  </div>
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    <Form.Group style={{ minWidth: 220 }}>
                      <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>Meta App ID</Form.Label>
                      <Form.Control size="sm" value={metaForm.appId} onChange={(e) => setM('appId', e.target.value)} placeholder="numbers only" />
                    </Form.Group>
                    <Form.Group style={{ minWidth: 220 }}>
                      <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>App Secret {metaInfo.hasSecret && <span style={{ color: '#16a34a' }}>— saved (blank keeps)</span>}</Form.Label>
                      <Form.Control size="sm" type="password" value={metaForm.appSecret} onChange={(e) => setM('appSecret', e.target.value)} placeholder="•••••" />
                    </Form.Group>
                    <Form.Group style={{ minWidth: 180 }}>
                      <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>Facebook Page id</Form.Label>
                      <Form.Control size="sm" value={metaForm.wantPageId} onChange={(e) => setM('wantPageId', e.target.value)} placeholder="numbers only" />
                    </Form.Group>
                    <Form.Group style={{ minWidth: 180 }}>
                      <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>Instagram id (optional)</Form.Label>
                      <Form.Control size="sm" value={metaForm.wantIgId} onChange={(e) => setM('wantIgId', e.target.value)} placeholder="numbers only" />
                    </Form.Group>
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                    <Button size="sm" variant="primary" disabled={metaBusy === 'save' || !metaForm.appId.trim() || !metaForm.wantPageId.trim()} onClick={saveMeta}>{metaBusy === 'save' ? 'Saving…' : 'Save'}</Button>
                    <Button size="sm" variant="success" disabled={metaBusy === 'connect'} onClick={connectMeta}>{metaBusy === 'connect' ? 'Opening…' : 'Connect Facebook →'}</Button>
                  </div>
                  {metaInfo.lastError && <div style={{ color: '#b45309', fontSize: 12, marginTop: 8 }}>Last error: {metaInfo.lastError}</div>}
                </>
              )}
              <div style={{ marginTop: 12, fontSize: 12, color: '#64748b' }}>Turn <b>Facebook</b> / <b>Instagram</b> on in the <b>⚡ Auto-publish → Switches</b> section to actually repost. Reposting ships OFF.</div>
            </div>

            <div style={card}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h5 style={{ margin: 0 }}>Repost queue</h5>
                <Button size="sm" variant="outline-secondary" style={{ marginLeft: 'auto' }} disabled={metaBusy === 'tick'} onClick={tickSocial}>{metaBusy === 'tick' ? 'Checking…' : '↻ Check now'}</Button>
              </div>
              {!posts.length ? (
                <div style={{ color: '#64748b', fontSize: 13, marginTop: 8 }}>Nothing reposted yet. Each auto video will appear here with its Facebook and Instagram status.</div>
              ) : (
                <div style={{ marginTop: 10, overflowX: 'auto' }}>
                  <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                    <thead><tr style={{ textAlign: 'left', color: '#64748b' }}><th>When</th><th>Kind</th><th>Facebook</th><th>Instagram</th><th>YouTube</th></tr></thead>
                    <tbody>
                      {posts.map((p) => (
                        <tr key={p._id} style={{ borderTop: '1px solid #f1f5f9' }}>
                          <td>{fmtDate(p.createdAt)}</td>
                          <td>{p.kind}</td>
                          <td style={{ color: statusColor(p.fbStatus) }}>{p.fbStatus}{p.fbError ? ' — ' + p.fbError : ''}</td>
                          <td style={{ color: statusColor(p.igStatus) }}>{p.igStatus}{p.igError ? ' — ' + p.igError : ''}</td>
                          <td>{p.youtubeId ? <a href={'https://youtu.be/' + p.youtubeId} target="_blank" rel="noopener noreferrer">watch ↗</a> : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )
      )}

      {/* Upload my own video + Queue tab */}
      {tab === 'upload' && (
        <>
          <div style={card}>
            <h5 style={{ marginTop: 0 }}>⬆️ Upload my own video</h5>
            {!connected && <Alert variant="warning" style={{ fontSize: 13 }}>Connect your channel in the <b>Channel &amp; comments</b> tab first.</Alert>}
            <p style={{ fontSize: 13, color: '#64748b', marginTop: -2 }}>Pick a video from this computer and publish it to the channel. Reposts to Facebook / Instagram too if those switches are on.</p>
            <Form onSubmit={doUpload}>
              <Form.Group className="mb-2">
                <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>Video file (mp4/mov, up to 600&nbsp;MB)</Form.Label>
                <Form.Control type="file" accept="video/*" size="sm" onChange={(e) => setUpFile(e.target.files && e.target.files[0])} disabled={upBusy} />
                {upFile && <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>{upFile.name} — {(upFile.size / (1024 * 1024)).toFixed(1)} MB</div>}
              </Form.Group>
              <Form.Group className="mb-2">
                <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>Title</Form.Label>
                <Form.Control size="sm" value={upForm.title} onChange={(e) => setU('title', e.target.value)} placeholder="pondyproperty.com — property for sale in Pondicherry" disabled={upBusy} />
              </Form.Group>
              <Form.Group className="mb-2">
                <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>Description</Form.Label>
                <Form.Control as="textarea" rows={3} size="sm" value={upForm.description} onChange={(e) => setU('description', e.target.value)} disabled={upBusy} />
              </Form.Group>
              <div style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
                <Form.Group>
                  <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>Visibility</Form.Label>
                  <Form.Select size="sm" style={{ width: 140 }} value={upForm.privacy} onChange={(e) => setU('privacy', e.target.value)} disabled={upBusy}>
                    <option value="public">Public</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="private">Private</option>
                  </Form.Select>
                </Form.Group>
                <Form.Check type="switch" id="asReel" label="This is a vertical Short (also allow Instagram Reel)" checked={!!upForm.asReel} onChange={(e) => setU('asReel', e.target.checked)} disabled={upBusy} style={{ marginTop: 18 }} />
              </div>
              {upBusy && <div style={{ fontSize: 12, color: '#64748b', marginTop: 10 }}>Uploading… {upPct}% {upPct >= 100 ? '— publishing on YouTube, please wait.' : ''}</div>}
              <Button type="submit" size="sm" variant="primary" className="mt-3" disabled={upBusy || !upFile || !connected}>{upBusy ? 'Uploading…' : 'Upload to YouTube'}</Button>
            </Form>
          </div>

          <div style={card}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h5 style={{ margin: 0 }}>Queue &amp; activity</h5>
              <Button size="sm" variant="outline-secondary" style={{ marginLeft: 'auto' }} onClick={loadQueue}>↻ Refresh</Button>
            </div>
            {!queue.length ? (
              <div style={{ color: '#64748b', fontSize: 13, marginTop: 8 }}>Nothing yet. Shorts, evening round-ups and your own uploads all appear here.</div>
            ) : (
              <div style={{ marginTop: 10, overflowX: 'auto' }}>
                <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                  <thead><tr style={{ textAlign: 'left', color: '#64748b' }}><th>When</th><th>Kind</th><th>Properties</th><th>Status</th><th>Video</th></tr></thead>
                  <tbody>
                    {queue.map((r) => (
                      <tr key={r._id} style={{ borderTop: '1px solid #f1f5f9' }}>
                        <td>{fmtDate(r.createdAt)}</td>
                        <td>{r.kind}</td>
                        <td>{(r.ppcIds || []).map((x) => '#' + x).join(' ') || (r.kind === 'manual' ? '—' : '')}</td>
                        <td style={{ color: r.status === 'uploaded' ? '#16a34a' : r.status === 'failed' ? '#dc2626' : '#64748b' }}>{r.status}{r.error ? ' — ' + r.error : ''}</td>
                        <td>{r.youtubeId ? <a href={'https://youtu.be/' + r.youtubeId} target="_blank" rel="noopener noreferrer">watch ↗</a> : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* YouTube Live + Facebook Live tab */}
      {tab === 'live' && (
        !liveInfo ? (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Spinner size="sm" animation="border" /> Loading…</div>
        ) : (
          <>
            {!liveInfo.connected && <Alert variant="warning" style={{ fontSize: 13 }}>Connect your channel in the <b>Channel &amp; comments</b> tab first.</Alert>}

            <div style={card}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h5 style={{ margin: 0 }}>🔴 Live — status</h5>
                {liveInfo.isLive
                  ? <span style={{ marginLeft: 'auto', fontWeight: 700, color: '#dc2626' }}>● ON AIR</span>
                  : <span style={{ marginLeft: 'auto', color: '#64748b', fontSize: 13 }}>off air</span>}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, fontSize: 13, marginTop: 8 }}>
                <span>Channel: <b style={{ color: liveInfo.connected ? '#16a34a' : '#dc2626' }}>{liveInfo.connected ? 'connected' : 'not connected'}</b></span>
                <span>Live switch: <b>{liveInfo.liveOn ? 'ON' : 'OFF'}</b></span>
                <span>Facebook mirror: <b>{liveInfo.fbMirror ? 'ON' : 'OFF'}</b>{liveInfo.fbMirror && !liveInfo.fbReady ? ' (connect FB first)' : ''}</span>
                <span>Auto-stop after: <b>{liveInfo.durationMin}</b> min</span>
              </div>
              {liveInfo.isLive && liveInfo.now && (
                <div style={{ marginTop: 10, fontSize: 13 }}>
                  Watch: <a href={liveInfo.now.watchUrl} target="_blank" rel="noopener noreferrer">{liveInfo.now.watchUrl}</a>
                  {liveInfo.now.fb ? ' · mirrored to Facebook' : ''}
                  {liveInfo.now.since ? ' · since ' + new Date(liveInfo.now.since).toLocaleTimeString('en-IN') : ''}
                </div>
              )}
              {liveInfo.lastError && <div style={{ color: '#b45309', fontSize: 12, marginTop: 8 }}>Last error: {liveInfo.lastError}</div>}
            </div>

            <div style={card}>
              <h5 style={{ marginTop: 0 }}>Settings</h5>
              <Form.Check type="switch" id="liveOn" label="Allow live broadcasts" checked={!!liveInfo.liveOn} disabled={liveBusy === 'save'} onChange={(e) => saveLive({ liveOn: e.target.checked })} />
              <Form.Check type="switch" id="fbMirror" label="Also stream to Facebook Live (needs Facebook connected)" className="mt-2" checked={!!liveInfo.fbMirror} disabled={liveBusy === 'save'} onChange={(e) => saveLive({ fbMirror: e.target.checked })} />
              <div style={{ display: 'flex', gap: 20, marginTop: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <Form.Group>
                  <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>Auto-stop after (minutes)</Form.Label>
                  <Form.Select size="sm" style={{ width: 120 }} value={liveInfo.durationMin} onChange={(e) => saveLive({ durationMin: +e.target.value })} disabled={liveBusy === 'save'}>
                    {[15, 30, 45, 60, 90, 120, 180, 240].map((n) => <option key={n} value={n}>{n}</option>)}
                  </Form.Select>
                </Form.Group>
                <Form.Group>
                  <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>Visibility</Form.Label>
                  <Form.Select size="sm" style={{ width: 140 }} value={liveInfo.privacy} onChange={(e) => saveLive({ privacy: e.target.value })} disabled={liveBusy === 'save'}>
                    <option value="public">Public</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="private">Private</option>
                  </Form.Select>
                </Form.Group>
              </div>
            </div>

            <div style={card}>
              <h5 style={{ marginTop: 0 }}>Go live</h5>
              <p style={{ fontSize: 12, color: '#64748b', marginTop: -4 }}>Builds one montage of the day's properties and loops it as a live broadcast. One broadcast at a time; it stops itself after the minutes set above.</p>
              <Form.Group className="mb-2" style={{ maxWidth: 520 }}>
                <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>Title (optional)</Form.Label>
                <Form.Control size="sm" value={liveForm.title} onChange={(e) => setLiveForm((f) => ({ ...f, title: e.target.value }))} placeholder="Pondy Property — property for sale, live" disabled={liveInfo.isLive} />
              </Form.Group>
              <Form.Group className="mb-2" style={{ maxWidth: 520 }}>
                <Form.Label style={{ fontSize: 12, fontWeight: 600 }}>Description (optional)</Form.Label>
                <Form.Control as="textarea" rows={2} size="sm" value={liveForm.description} onChange={(e) => setLiveForm((f) => ({ ...f, description: e.target.value }))} disabled={liveInfo.isLive} />
              </Form.Group>
              <Form.Check type="switch" id="liveFbNow" label="Mirror this broadcast to Facebook" checked={!!liveForm.fbMirror} onChange={(e) => setLiveForm((f) => ({ ...f, fbMirror: e.target.checked }))} disabled={liveInfo.isLive} className="mb-2" />
              <div style={{ display: 'flex', gap: 10 }}>
                {!liveInfo.isLive
                  ? <Button size="sm" variant="danger" disabled={liveBusy === 'start' || !liveInfo.connected || !liveInfo.liveOn} onClick={goLive}>{liveBusy === 'start' ? 'Starting…' : '🔴 Go live now'}</Button>
                  : <Button size="sm" variant="outline-danger" disabled={liveBusy === 'stop'} onClick={endLive}>{liveBusy === 'stop' ? 'Stopping…' : '■ Stop broadcast'}</Button>}
                <Button size="sm" variant="outline-secondary" onClick={loadLive}>↻ Refresh</Button>
              </div>
              {!liveInfo.liveOn && <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 8 }}>Turn on "Allow live broadcasts" above to enable Go live.</div>}
            </div>

            {liveInfo.recent && liveInfo.recent.length > 0 && (
              <div style={card}>
                <h5 style={{ marginTop: 0 }}>Recent broadcasts</h5>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                    <thead><tr style={{ textAlign: 'left', color: '#64748b' }}><th>Started</th><th>Status</th><th>Facebook</th><th>Watch</th></tr></thead>
                    <tbody>
                      {liveInfo.recent.map((s) => (
                        <tr key={s._id} style={{ borderTop: '1px solid #f1f5f9' }}>
                          <td>{s.startedAt ? new Date(s.startedAt).toLocaleString('en-IN') : fmtDate(s.createdAt)}</td>
                          <td style={{ color: s.status === 'ended' ? '#16a34a' : '#dc2626' }}>{s.status === 'live' ? 'on air' : s.status}{s.error ? ' — ' + s.error : ''}</td>
                          <td>{s.fbId ? 'yes' : '—'}</td>
                          <td>{s.watchUrl ? <a href={s.watchUrl} target="_blank" rel="noopener noreferrer">open ↗</a> : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )
      )}

      {/* Comments modal */}
      <Modal show={!!cmVideo} onHide={() => setCmVideo(null)} size="lg" scrollable>
        <Modal.Header closeButton><Modal.Title style={{ fontSize: 16 }}>Comments — {cmVideo && cmVideo.title}</Modal.Title></Modal.Header>
        <Modal.Body>
          {cmLoading && !threads.length ? (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Spinner size="sm" animation="border" /> Loading…</div>
          ) : !threads.length ? (
            <div style={{ color: '#64748b', fontSize: 13 }}>No comments.</div>
          ) : (
            threads.map((t) => (
              <div key={t.id} style={{ borderBottom: '1px solid #f1f5f9', padding: '10px 0' }}>
                <div style={{ display: 'flex', gap: 10 }}>
                  {t.authorImg && <img src={t.authorImg} alt="" style={{ width: 32, height: 32, borderRadius: '50%' }} />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13 }}>
                      <b>{t.author}</b> <span style={{ color: '#94a3b8', fontSize: 11 }}>{fmtDate(t.publishedAt)} · {fmtNum(t.likes)} likes</span>
                    </div>
                    <div style={{ fontSize: 13, whiteSpace: 'pre-wrap', marginTop: 2 }}>{t.text}</div>
                    {t.replies && t.replies.map((r) => (
                      <div key={r.id} style={{ marginTop: 6, marginLeft: 12, paddingLeft: 10, borderLeft: '2px solid #e2e8f0' }}>
                        <div style={{ fontSize: 12 }}><b>{r.author}</b> <span style={{ color: '#94a3b8', fontSize: 11 }}>{fmtDate(r.publishedAt)}</span></div>
                        <div style={{ fontSize: 12.5, whiteSpace: 'pre-wrap' }}>{r.text}</div>
                      </div>
                    ))}
                    <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                      <Form.Control
                        size="sm" placeholder="Reply…" value={replyText[t.id] || ''}
                        onChange={(e) => setReplyText((s) => ({ ...s, [t.id]: e.target.value }))}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); sendReply(t.id); } }}
                      />
                      <Button size="sm" variant="primary" onClick={() => sendReply(t.id)} disabled={!(replyText[t.id] || '').trim()}>Reply</Button>
                      <Button size="sm" variant="outline-danger" onClick={() => hideComment(t.id)} title="Hide from video">Hide</Button>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
          {cmNext && (
            <div style={{ marginTop: 10 }}>
              <Button size="sm" variant="outline-secondary" disabled={cmLoading} onClick={() => loadComments(cmVideo.id, cmNext)}>{cmLoading ? 'Loading…' : 'Load more comments'}</Button>
            </div>
          )}
        </Modal.Body>
      </Modal>
    </div>
  );
}

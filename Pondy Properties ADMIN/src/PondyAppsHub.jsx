// ============================================================
// PondyAppsHub.jsx — Pondy Pass shared login across Rent Pondy,
// Pondy Property and Pondy Job (this panel controls Pondy Property only).
//
// API (admin token added by the global axios interceptor):
//   GET /hub/admin/settings
//   PUT /hub/admin/settings   body: { sharedLogin?, showOtherApps? }
//   GET /hub/admin/stats?days=30
// ============================================================

import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Card, Form, Button, Spinner, Table, Row, Col } from 'react-bootstrap';

const API = process.env.REACT_APP_API_URL;
const APP_NAMES = { rp: 'Rent Pondy', pp: 'Pondy Property', pj: 'Pondy Job' };

const PondyAppsHub = () => {
  const [settings, setSettings] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const [okMsg, setOkMsg] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [s, st] = await Promise.all([
        axios.get(`${API}/hub/admin/settings`),
        axios.get(`${API}/hub/admin/stats`, { params: { days: 30 } }),
      ]);
      setSettings(s.data);
      setStats(st.data);
    } catch (e) {
      setError(e?.response?.data?.message || e?.response?.data?.error || e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async (field, value) => {
    const prev = settings;
    setSettings({ ...settings, [field]: value });
    setSaving(field);
    setError(''); setOkMsg('');
    try {
      const res = await axios.put(`${API}/hub/admin/settings`, { [field]: value });
      setSettings(res.data);
      setOkMsg(`${field === 'sharedLogin' ? 'Shared login' : 'Show other apps'} turned ${value ? 'ON' : 'OFF'}.`);
      setTimeout(() => setOkMsg(''), 2500);
    } catch (e) {
      setSettings(prev);
      setError(e?.response?.data?.message || e?.response?.data?.error || e.message);
    } finally {
      setSaving('');
    }
  };

  const fmtDate = (d) => (d ? new Date(d).toLocaleString() : '—');

  const switchRow = (field, title, help) => (
    <div className="mb-3 p-3" style={{ border: '1px solid #e3e3e3', borderRadius: 8, background: '#fff' }}>
      <div className="d-flex align-items-center justify-content-between">
        <strong>{title}</strong>
        <div className="d-flex align-items-center">
          {saving === field && <small className="text-muted me-2">Saving…</small>}
          <Form.Check
            type="switch"
            id={`hub-${field}`}
            checked={!!(settings && settings[field])}
            disabled={!settings || !!saving}
            onChange={(e) => save(field, e.target.checked)}
            label={settings && settings[field] ? 'ON' : 'OFF'}
          />
        </div>
      </div>
      <small className="text-muted d-block mt-1">{help}</small>
    </div>
  );

  const statCard = (title, value, split) => (
    <Card className="h-100" style={{ background: '#F7FAF8' }}>
      <Card.Body className="py-3">
        <small className="text-muted d-block">{title}</small>
        <div style={{ fontSize: 26, fontWeight: 700, color: '#1a7c3e' }}>{value}</div>
        <small className="text-muted">{split}</small>
      </Card.Body>
    </Card>
  );

  return (
    <div className="p-3">
      <Card style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.08)' }}>
        <Card.Header style={{ background: '#F0F2F5' }}>
          <h5 className="m-0">Pondy Apps Hub</h5>
        </Card.Header>
        <Card.Body>
          <p className="text-muted" style={{ fontSize: 14 }}>
            One login across <strong>Rent Pondy</strong>, <strong>Pondy Property</strong> and <strong>Pondy Job</strong>.
            These switches control Pondy Property only; each app has its own.
          </p>

          {error && <div className="alert alert-danger py-2">{error}</div>}
          {okMsg && <div className="alert alert-success py-2">{okMsg}</div>}

          {loading && !settings ? (
            <div className="p-4 text-center"><Spinner animation="border" /></div>
          ) : (
            <>
              {switchRow(
                'sharedLogin',
                'Shared login (same number in all 3 apps)',
                'When ON, a person already logged in to Rent Pondy or Pondy Job is logged in to Pondy Property automatically (no OTP). When OFF, they must log in here with OTP.'
              )}
              {switchRow(
                'showOtherApps',
                'Show other apps inside the app',
                'When ON, the Pondy Property app shows Rent Pondy and Pondy Job so people can open them from inside the app.'
              )}
              <div className="mb-4 p-2" style={{ background: '#F0F2F5', borderRadius: 6 }}>
                <small className="d-block">Last updated by: <strong>{settings?.updatedBy || '—'}</strong></small>
                <small className="d-block">Last updated at: <strong>{fmtDate(settings?.updatedAt)}</strong></small>
              </div>

              <div className="d-flex align-items-center justify-content-between mb-2">
                <h6 className="m-0">Last 30 days — people who came from the other apps</h6>
                <Button variant="outline-secondary" size="sm" onClick={load} disabled={loading}>
                  {loading ? 'Loading…' : 'Reload'}
                </Button>
              </div>
              <Row className="g-3 mb-4">
                <Col md={6}>
                  {statCard(
                    'Logins via other apps',
                    stats?.totals?.logins ?? 0,
                    `Rent Pondy ${stats?.byApp?.rp?.logins ?? 0} · Pondy Job ${stats?.byApp?.pj?.logins ?? 0}`
                  )}
                </Col>
                <Col md={6}>
                  {statCard(
                    'New users brought by other apps',
                    stats?.totals?.newUsers ?? 0,
                    `Rent Pondy ${stats?.byApp?.rp?.newUsers ?? 0} · Pondy Job ${stats?.byApp?.pj?.newUsers ?? 0}`
                  )}
                </Col>
              </Row>

              <h6>Recent shared logins (latest 50)</h6>
              {stats?.recent?.length ? (
                <Table striped bordered hover responsive size="sm">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Phone</th>
                      <th>Came from</th>
                      <th>New user</th>
                      <th>Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.recent.map((r, i) => (
                      <tr key={`${r.phone}-${r.at}-${i}`}>
                        <td>{i + 1}</td>
                        <td>{r.phone}</td>
                        <td>{APP_NAMES[r.from] || r.from}</td>
                        <td>{r.newUser ? 'Yes' : 'No'}</td>
                        <td>{fmtDate(r.at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              ) : (
                <small className="text-muted">No shared logins yet.</small>
              )}
            </>
          )}
        </Card.Body>
      </Card>
    </div>
  );
};

export default PondyAppsHub;

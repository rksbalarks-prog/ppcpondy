import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { Form, Spinner } from 'react-bootstrap';

/**
 * City Settings (10 Dec 2026, same as Rent Pondy) — switch the Chennai section on or off.
 *   OFF: the app and website hide the Pondicherry / Chennai switch, and every
 *        list shows all records as one city (the server stops splitting by
 *        city, so even old app versions see one list).
 *   ON:  the Pondicherry / Chennai split as before.
 * Backed by GET/PUT `${API}/platform-config/admin` (admin token).
 */
const CitySettings = () => {
  const API_URL = process.env.REACT_APP_API_URL;
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.get(`${API_URL}/platform-config/admin`);
      setSettings(res.data);
    } catch (err) {
      setError('Failed to load the city settings.');
    } finally {
      setLoading(false);
    }
  }, [API_URL]);

  useEffect(() => { load(); }, [load]);

  const toggle = async (value) => {
    const msg = value
      ? 'Turn the Chennai section ON? The app and website will show the Pondicherry / Chennai switch again.'
      : 'Turn the Chennai section OFF? The app and website will hide the Chennai switch and show every listing as one city.';
    if (!window.confirm(msg)) return;
    const prev = settings;
    setSettings({ ...settings, chennaiEnabled: value });
    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      const res = await axios.put(`${API_URL}/platform-config/admin`, { chennaiEnabled: value });
      setSettings(res.data);
      setSavedMsg(`Chennai section turned ${value ? 'ON' : 'OFF'}.`);
    } catch (err) {
      setSettings(prev);
      setError('Failed to save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const cardStyle = {
    padding: '18px 20px',
    borderRadius: 12,
    border: '1px solid #e3e3e3',
    background: '#fff',
    boxShadow: '0 2px 10px rgba(0,0,0,0.05)',
    marginBottom: 16,
    maxWidth: 720,
  };

  return (
    <div className="container-fluid p-3">
      <h4 style={{ color: '#4F4B7E', fontWeight: 700 }}>City Settings</h4>
      <p className="text-muted" style={{ fontSize: 14 }}>
        Turn the Chennai section on or off for the Pondy Property app and website.
      </p>

      {loading && <Spinner animation="border" size="sm" />}
      {error && <div className="alert alert-danger py-2">{error}</div>}
      {savedMsg && <div className="alert alert-success py-2">{savedMsg}</div>}

      {settings && (
        <div style={cardStyle}>
          <div className="d-flex align-items-center justify-content-between">
            <div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>Chennai section</div>
              <div className="text-muted" style={{ fontSize: 13 }}>
                {settings.chennaiEnabled
                  ? 'ON — people can switch between Pondicherry and Chennai.'
                  : 'OFF — no Chennai switch; every listing is shown as one city (Pondicherry).'}
              </div>
            </div>
            <Form.Check
              type="switch"
              id="chennai-enabled"
              checked={!!settings.chennaiEnabled}
              disabled={saving}
              onChange={(e) => toggle(e.target.checked)}
              style={{ transform: 'scale(1.4)' }}
            />
          </div>
          <hr />
          <ul className="text-muted mb-0" style={{ fontSize: 13 }}>
            <li>Takes effect on the server within a minute, for the app already on phones too.</li>
            <li>The Chennai switch disappears from the website at once, and from the app from its next update.</li>
            <li>Chennai records are kept. Turn it back on any time and the split returns as it was.</li>
          </ul>
          {settings.updatedAt && (
            <div className="text-muted mt-2" style={{ fontSize: 12 }}>
              Last changed {new Date(settings.updatedAt).toLocaleString()}
              {settings.updatedBy ? ` by ${settings.updatedBy}` : ''}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CitySettings;

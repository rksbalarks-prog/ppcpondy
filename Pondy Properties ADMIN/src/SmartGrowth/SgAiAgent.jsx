// Autobot > WhatsApp AI Agent (owner, 15 Dec 2026) — the AI that talks to
// Pondy Property customers on the shared WhatsApp number (PM Matrimony's AI
// agent, ported). The agent runs on the Rent Pondy server; this page reaches it
// through our backend's /wa-ai proxy (PPC/WhatsAppAi), which only ever shows
// and changes Pondy Property's side. The page is AiAgentPanel.jsx — the same
// file as in the Rent Pondy and Pondy Job admins.

import React from 'react';
import axios from 'axios';
import AiAgentPanel from './AiAgentPanel';
import { getAdminToken } from '../utils/authToken';

const API_ROOT = process.env.REACT_APP_SG_API_URL || process.env.REACT_APP_API_URL || '';
const http = axios.create({ baseURL: `${API_ROOT.replace(/\/+$/, '')}/wa-ai`, timeout: 120000 });
http.interceptors.request.use((cfg) => {
  const t = getAdminToken();
  if (t && !cfg.headers.Authorization) cfg.headers.Authorization = `Bearer ${t}`;
  try { const n = localStorage.getItem('adminName') || ''; if (n) cfg.headers['x-admin-name'] = n; } catch (_) { /* storage blocked */ }
  return cfg;
});

const call = (method, path, { params, body } = {}) =>
  http.request({ method, url: path, params, data: body }).then(
    (r) => r.data,
    (err) => {
      const d = err.response && err.response.data;
      throw new Error((d && (d.message || d.error)) || err.message || 'Request failed.');
    },
  );

const BRANDS = [{ key: 'pp', label: 'Pondy Property' }];

export default function SgAiAgent() {
  return <AiAgentPanel call={call} brands={BRANDS} />;
}

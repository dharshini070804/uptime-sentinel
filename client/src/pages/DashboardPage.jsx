import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api.js';
import StatusBadge from '../components/StatusBadge.jsx';
import MonitorForm from '../components/MonitorForm.jsx';

const timeAgo = (d) => {
  if (!d) return 'never';
  const s = Math.round((Date.now() - new Date(d)) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  return `${Math.round(s / 3600)}h ago`;
};

export default function DashboardPage() {
  const [monitors, setMonitors] = useState([]);
  const [summary, setSummary] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [m, d] = await Promise.all([api.get('/monitors'), api.get('/dashboard')]);
      setMonitors(m.data.monitors);
      setSummary(d.data.summary);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load + poll every 15s so status changes appear without a refresh.
  useEffect(() => {
    load();
    const id = setInterval(load, 15000);
    return () => clearInterval(id);
  }, [load]);

  const act = async (fn) => {
    try { await fn(); await load(); } catch (err) { setError(errorMessage(err)); }
  };
  const checkNow = (m) => act(() => api.post(`/monitors/${m._id}/check`));
  const toggle = (m) => act(() => api.put(`/monitors/${m._id}`, { active: !m.active }));
  const remove = (m) => {
    if (window.confirm(`Delete "${m.name}" and all its history?`)) act(() => api.delete(`/monitors/${m._id}`));
  };

  return (
    <>
      <div className="row between">
        <h2>Monitors</h2>
        {!showForm && <button className="btn" onClick={() => setShowForm(true)}>+ Add monitor</button>}
      </div>

      {summary && (
        <div className="stats">
          <div className="card stat"><b>{summary.total}</b><span>Total</span></div>
          <div className="card stat up"><b>{summary.up}</b><span>Up</span></div>
          <div className="card stat down"><b>{summary.down}</b><span>Down</span></div>
          <div className="card stat warn"><b>{summary.openIncidents}</b><span>Open incidents</span></div>
        </div>
      )}

      {showForm && (
        <MonitorForm
          onCancel={() => setShowForm(false)}
          onSaved={() => { setShowForm(false); setTimeout(load, 1500); load(); }}
        />
      )}
      {error && <p className="error">{error}</p>}
      {loading && <p className="muted">Loading…</p>}
      {!loading && monitors.length === 0 && (
        <div className="card empty">No monitors yet. Add your first URL to start tracking uptime.</div>
      )}

      {monitors.length > 0 && (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr><th>Status</th><th>Name</th><th>Interval</th><th>Response</th><th>Last check</th><th /></tr>
            </thead>
            <tbody>
              {monitors.map((m) => (
                <tr key={m._id} className={m.active ? '' : 'paused'}>
                  <td>{m.active ? <StatusBadge status={m.status} /> : <span className="badge unknown">paused</span>}</td>
                  <td><Link to={`/monitors/${m._id}`}>{m.name}</Link><div className="muted small">{m.url}</div></td>
                  <td>{m.intervalSeconds}s</td>
                  <td>{m.lastResponseMs != null ? `${m.lastResponseMs} ms` : '—'}</td>
                  <td>{timeAgo(m.lastCheckedAt)}</td>
                  <td className="actions">
                    <button className="btn small ghost" onClick={() => checkNow(m)}>Check now</button>
                    <button className="btn small ghost" onClick={() => toggle(m)}>{m.active ? 'Pause' : 'Resume'}</button>
                    <button className="btn small danger" onClick={() => remove(m)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

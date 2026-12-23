import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import api, { errorMessage } from '../api.js';
import StatusBadge from '../components/StatusBadge.jsx';
import MonitorForm from '../components/MonitorForm.jsx';

const fmtDuration = (ms) => {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
};

export default function MonitorDetailPage() {
  const { id } = useParams();
  const [monitor, setMonitor] = useState(null);
  const [checks, setChecks] = useState([]);
  const [stats, setStats] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [m, c, s, i] = await Promise.all([
        api.get(`/monitors/${id}`),
        api.get(`/monitors/${id}/checks?limit=50`),
        api.get(`/monitors/${id}/stats`),
        api.get(`/incidents?monitor=${id}`),
      ]);
      setMonitor(m.data.monitor);
      setChecks(c.data.checks);
      setStats(s.data.stats);
      setIncidents(i.data.incidents);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  if (error && !monitor) return <p className="error">{error} <Link to="/">Back</Link></p>;
  if (!monitor) return <p className="muted">Loading…</p>;

  // API returns newest first; the chart wants oldest -> newest.
  const chartData = [...checks].reverse().map((c) => ({
    time: new Date(c.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    ms: c.status === 'up' ? c.responseMs : null,
  }));

  return (
    <>
      <p><Link to="/">← All monitors</Link></p>
      <div className="row between">
        <div>
          <h2>{monitor.name} <StatusBadge status={monitor.status} /></h2>
          <p className="muted">{monitor.url}</p>
        </div>
        <button className="btn ghost" onClick={() => setEditing(!editing)}>{editing ? 'Close' : 'Edit'}</button>
      </div>

      {editing && (
        <MonitorForm monitor={monitor} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} />
      )}
      {error && <p className="error">{error}</p>}

      <div className="stats">
        <div className="card stat"><b>{stats?.uptime24h != null ? `${stats.uptime24h}%` : '—'}</b><span>Uptime (24h)</span></div>
        <div className="card stat"><b>{stats?.avgResponseMs24h != null ? `${stats.avgResponseMs24h} ms` : '—'}</b><span>Avg response (24h)</span></div>
        <div className="card stat"><b>{stats?.checks24h ?? 0}</b><span>Checks (24h)</span></div>
      </div>

      <div className="card">
        <h3>Response time (last {checks.length} checks)</h3>
        {chartData.length === 0 ? (
          <p className="muted">No checks yet.</p>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="time" fontSize={12} />
              <YAxis unit=" ms" fontSize={12} width={70} />
              <Tooltip />
              <Line type="monotone" dataKey="ms" stroke="#4f46e5" dot={false} connectNulls={false} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="two-col">
        <div className="card">
          <h3>Incidents</h3>
          {incidents.length === 0 ? <p className="muted">No incidents 🎉</p> : (
            <ul className="list">
              {incidents.map((i) => (
                <li key={i._id}>
                  <span className={`badge ${i.status === 'open' ? 'down' : 'up'}`}>{i.status}</span>{' '}
                  {new Date(i.startedAt).toLocaleString()} · {fmtDuration(i.durationMs)}
                  <div className="muted small">{i.cause}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <h3>Recent checks</h3>
          <ul className="list">
            {checks.slice(0, 10).map((c) => (
              <li key={c._id}>
                <StatusBadge status={c.status} /> {new Date(c.checkedAt).toLocaleTimeString()}
                {' · '}{c.statusCode ?? 'no response'}{c.responseMs != null && ` · ${c.responseMs} ms`}
                {c.error && <div className="muted small">{c.error}</div>}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}

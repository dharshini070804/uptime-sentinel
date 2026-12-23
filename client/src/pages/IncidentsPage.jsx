import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api.js';

export default function IncidentsPage() {
  const [filter, setFilter] = useState('');
  const [incidents, setIncidents] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.get('/incidents', { params: filter ? { status: filter } : {} })
      .then((r) => { setIncidents(r.data.incidents); setError(''); })
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [filter]);

  return (
    <>
      <div className="row between">
        <h2>Incidents</h2>
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All</option>
          <option value="open">Open</option>
          <option value="resolved">Resolved</option>
        </select>
      </div>
      {error && <p className="error">{error}</p>}
      {loading && <p className="muted">Loading…</p>}
      {!loading && incidents.length === 0 && <div className="card empty">No incidents found.</div>}
      {incidents.length > 0 && (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Status</th><th>Monitor</th><th>Cause</th><th>Started</th><th>Resolved</th></tr></thead>
            <tbody>
              {incidents.map((i) => (
                <tr key={i._id}>
                  <td><span className={`badge ${i.status === 'open' ? 'down' : 'up'}`}>{i.status}</span></td>
                  <td>{i.monitor ? <Link to={`/monitors/${i.monitor._id}`}>{i.monitor.name}</Link> : 'deleted'}</td>
                  <td>{i.cause}</td>
                  <td>{new Date(i.startedAt).toLocaleString()}</td>
                  <td>{i.resolvedAt ? new Date(i.resolvedAt).toLocaleString() : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

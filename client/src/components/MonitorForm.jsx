import { useState } from 'react';
import api, { errorMessage } from '../api.js';

const empty = { name: '', url: '', intervalSeconds: 60, expectedStatus: 200 };

// Used for both create (no `monitor` prop) and edit.
export default function MonitorForm({ monitor, onSaved, onCancel }) {
  const [form, setForm] = useState(monitor ? { ...empty, ...monitor } : empty);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    const body = {
      name: form.name,
      url: form.url,
      intervalSeconds: Number(form.intervalSeconds),
      expectedStatus: Number(form.expectedStatus),
    };
    try {
      const { data } = monitor
        ? await api.put(`/monitors/${monitor._id}`, body)
        : await api.post('/monitors', body);
      onSaved(data.monitor);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="card form-grid" onSubmit={submit}>
      <label>Name<input value={form.name} onChange={set('name')} placeholder="Marketing site" required /></label>
      <label>URL<input value={form.url} onChange={set('url')} placeholder="https://example.com" required /></label>
      <label>Check every (seconds)
        <input type="number" min="30" max="3600" value={form.intervalSeconds} onChange={set('intervalSeconds')} />
      </label>
      <label>Expected status code
        <input type="number" min="100" max="599" value={form.expectedStatus} onChange={set('expectedStatus')} />
      </label>
      {error && <p className="error full">{error}</p>}
      <div className="full row">
        <button className="btn" disabled={saving}>{saving ? 'Saving…' : monitor ? 'Save changes' : 'Add monitor'}</button>
        <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

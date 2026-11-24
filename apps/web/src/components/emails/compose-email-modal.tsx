import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { api } from '../../api/client';
import toast from 'react-hot-toast';

export function ComposeEmailModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [file, setFile] = useState<File>();
  const [count, setCount] = useState<number>();
  const [submitting, setSubmitting] = useState(false);
  async function selectFile(next?: File) {
    setFile(next);
    setCount(undefined);
    if (!next) return;
    const form = new FormData();
    form.append('file', next);
    try {
      setCount((await api.post('/emails/preview-recipients', form)).data.count);
    } catch {
      toast.error('Could not find valid emails in this file');
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return toast.error('Upload a CSV or text file first');
    const form = new FormData(event.currentTarget);
    form.append('file', file);
    form.set('startAt', new Date(String(form.get('startAt'))).toISOString());
    setSubmitting(true);
    try {
      const { data } = await api.post('/emails/batches', form);
      toast.success(`${data.scheduled} emails scheduled`);
      onCreated();
      onClose();
    } catch (error: any) {
      toast.error(error.response?.data?.message ?? 'Could not schedule emails');
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <form onSubmit={submit} className="card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold">Compose new email</h2>
            <p className="text-sm text-muted">Schedule a personalizable batch for later delivery.</p>
          </div>
          <button
            type="button"
            className="rounded p-2 hover:bg-slate-100"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>
        <div className="grid gap-4">
          <label className="text-sm font-medium">
            Subject
            <input
              name="subject"
              required
              maxLength={998}
              className="input mt-1"
              placeholder="Your email subject"
            />
          </label>
          <label className="text-sm font-medium">
            Body
            <textarea
              name="body"
              required
              rows={6}
              className="input mt-1"
              placeholder="Write your message…"
            />
          </label>
          <label className="text-sm font-medium">
            Email leads (.csv or .txt)
            <input
              type="file"
              accept=".csv,.txt,text/plain,text/csv"
              className="mt-1 block w-full text-sm"
              onChange={(e) => selectFile(e.target.files?.[0])}
            />
            {count !== undefined && (
              <span className="mt-1 block text-sm text-emerald-700">
                {count} valid email addresses detected
              </span>
            )}
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="text-sm font-medium">
              Start time
              <input
                name="startAt"
                type="datetime-local"
                required
                className="input mt-1"
                min={new Date().toISOString().slice(0, 16)}
              />
            </label>
            <label className="text-sm font-medium">
              Delay (ms)
              <input
                name="delayBetweenMs"
                type="number"
                min="0"
                defaultValue="2000"
                required
                className="input mt-1"
              />
            </label>
            <label className="text-sm font-medium">
              Hourly limit
              <input
                name="hourlyLimit"
                type="number"
                min="1"
                defaultValue="200"
                required
                className="input mt-1"
              />
            </label>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button disabled={submitting} className="btn-primary">
            {submitting ? 'Scheduling…' : 'Schedule emails'}
          </button>
        </div>
      </form>
    </div>
  );
}

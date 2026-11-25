import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Clock3, Paperclip, Upload, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { api } from '../api/client';
import { toKolkataDateTimeInput } from '../utils/date';

type Sender = {
  id: string;
  fromName: string;
  fromEmail: string;
  hourlyLimit: number;
};

export function ComposePage() {
  const navigate = useNavigate();
  const [file, setFile] = useState<File>();
  const [count, setCount] = useState<number>();
  const [fileInputKey, setFileInputKey] = useState(0);
  const [sending, setSending] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  // Keep the default only slightly in the future. The user can then choose an exact
  // IST minute without the old five-minute default looking like a forced time.
  const [startAt, setStartAt] = useState(() => toKolkataDateTimeInput(new Date(Date.now() + 60_000)));
  const senders = useQuery<{ data: Sender[] }>({
    queryKey: ['senders'],
    queryFn: async () => (await api.get('/senders')).data,
  });
  async function onFile(next?: File) {
    setFile(next);
    setCount(undefined);
    if (!next) return;
    const data = new FormData();
    data.append('file', next);
    try {
      setCount((await api.post('/emails/preview-recipients', data)).data.count);
    } catch {
      toast.error('No valid email addresses found in that file');
    }
  }
  function removeFile() {
    setFile(undefined);
    setCount(undefined);
    setFileInputKey((value) => value + 1);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return toast.error('Please upload your recipient list');
    const data = new FormData(event.currentTarget);
    data.append('file', file);
    data.set('startAt', new Date(String(data.get('startAt'))).toISOString());
    setSending(true);
    try {
      const response = await api.post('/emails/batches', data);
      toast.success(`${response.data.scheduled} emails scheduled`);
      navigate('/dashboard');
    } catch (error: any) {
      toast.error(error.response?.data?.message ?? 'Could not schedule this email');
    } finally {
      setSending(false);
    }
  }
  return (
    <main className="min-h-screen bg-white">
      <form onSubmit={submit}>
        <header className="flex h-14 items-center justify-between border-b border-slate-100 px-4">
          <Link to="/dashboard" className="flex items-center gap-2 text-xl font-medium">
            <ArrowLeft size={19} />
            Compose New Email
          </Link>
          <div className="flex items-center gap-2">
            <label className="mail-icon-button cursor-pointer">
              <Paperclip size={17} />
              <input
                key={`attachment-${fileInputKey}`}
                type="file"
                accept=".csv,.txt,text/plain,text/csv"
                className="hidden"
                onChange={(e) => onFile(e.target.files?.[0])}
              />
            </label>
            <button type="button" onClick={() => setScheduleOpen(!scheduleOpen)} className="mail-icon-button">
              <Clock3 size={17} />
            </button>
            <button className="btn-secondary px-5 py-1.5" disabled={sending}>
              {sending ? 'Scheduling…' : 'Send Later'}
            </button>
          </div>
        </header>
        <section className="mx-auto max-w-[740px] pt-7">
          <div className="grid grid-cols-[42px_1fr] items-center border-b border-slate-100 py-2 text-[11px]">
            <label className="text-slate-700">From</label>
            <select
              name="senderId"
              required
              disabled={senders.isLoading || !senders.data?.data.length}
              className="w-fit rounded-md bg-slate-100 px-2 py-2 text-[11px] outline-none disabled:cursor-not-allowed"
            >
              {senders.isLoading && <option>Loading sender…</option>}
              {senders.data?.data.map((sender) => (
                <option key={sender.id} value={sender.id}>
                  {sender.fromName} &lt;{sender.fromEmail}&gt;
                </option>
              ))}
              {!senders.isLoading && !senders.data?.data.length && <option>No sender configured</option>}
            </select>
          </div>
          <div className="grid grid-cols-[42px_1fr_auto] items-center border-b border-slate-100 py-2 text-[11px]">
            <span>To</span>
            <div className="flex min-h-8 flex-wrap items-center gap-1">
              {count ? (
                <>
                  <span className="rounded-full border border-emerald-500 px-2 py-0.5 text-[10px] text-emerald-700">
                    {count} recipients uploaded
                  </span>
                  <span className="text-slate-400">from {file?.name}</span>
                  <button
                    type="button"
                    onClick={removeFile}
                    className="mail-icon-button -my-1 p-1 hover:text-red-600"
                    aria-label="Remove uploaded recipient list"
                  >
                    <X size={13} />
                  </button>
                </>
              ) : (
                <span className="text-slate-300">recipient@example.com</span>
              )}
            </div>
            <label className="flex cursor-pointer items-center gap-1 text-emerald-600">
              <Upload size={13} />
              Upload List
              <input
                key={`upload-list-${fileInputKey}`}
                type="file"
                accept=".csv,.txt,text/plain,text/csv"
                className="hidden"
                onChange={(e) => onFile(e.target.files?.[0])}
              />
            </label>
          </div>
          <div className="grid grid-cols-[42px_1fr] items-center border-b border-slate-100 py-2 text-[11px]">
            <label>Subject</label>
            <input
              name="subject"
              required
              className="outline-none placeholder:text-slate-300"
              placeholder="Subject"
            />
          </div>
          <div className="flex items-center gap-5 py-3 text-[11px]">
            <label>
              Delay between 2 emails{' '}
              <input
                name="delayBetweenMs"
                type="number"
                min="0"
                required
                defaultValue="2000"
                className="ml-2 w-20 rounded-md border border-slate-200 px-2 py-1"
              />
            </label>
            <label>
              Hourly Limit{' '}
              <input
                name="hourlyLimit"
                type="number"
                min="1"
                required
                defaultValue="200"
                className="ml-2 w-20 rounded-md border border-slate-200 px-2 py-1"
              />
            </label>
          </div>
          <input name="startAt" type="hidden" value={startAt} />
          <p className="mb-2 text-[11px] text-slate-500">
            Scheduled for: <span className="font-medium text-slate-700">{startAt.replace('T', ' ')} IST</span>
          </p>
          <div className="rounded-lg bg-slate-50 px-3 py-3">
            <textarea
              name="body"
              required
              className="h-[285px] w-full resize-none bg-transparent text-sm outline-none placeholder:text-slate-300"
              placeholder="Type Your Reply…"
            />
          </div>
          {file && (
            <div className="mt-3 inline-flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-xs">
              <Paperclip size={15} className="text-emerald-600" />
              <span>{file.name}</span>
              <span className="text-slate-400">{count ?? 0} valid recipients</span>
              <button
                type="button"
                onClick={removeFile}
                className="mail-icon-button -my-1 p-1 hover:text-red-600"
                aria-label="Remove uploaded recipient list"
              >
                <X size={14} />
              </button>
            </div>
          )}
        </section>
        {scheduleOpen && (
          <aside className="absolute right-8 top-16 w-56 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
            <p className="mb-3 text-xs font-medium">Send Later</p>
            <label className="block text-[11px] text-slate-500">
              Pick date &amp; time (IST)
              <input
                type="datetime-local"
                value={startAt}
                min={toKolkataDateTimeInput(new Date())}
                step="60"
                onChange={(event) => setStartAt(event.target.value)}
                className="mt-2 w-full rounded border border-slate-200 px-2 py-2 text-slate-700 outline-none focus:border-emerald-500"
              />
            </label>
            <button
              type="button"
              onClick={() => setScheduleOpen(false)}
              className="btn-secondary mt-4 w-full py-1"
            >
              Done
            </button>
          </aside>
        )}
      </form>
    </main>
  );
}

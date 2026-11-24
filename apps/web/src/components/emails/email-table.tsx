import type { ScheduledEmail } from '../../types/email';
import { StatusBadge } from '../ui/status-badge';
export function EmailTable({
  emails,
  mode,
  loading,
}: {
  emails: ScheduledEmail[];
  mode: 'scheduled' | 'sent';
  loading: boolean;
}) {
  if (loading) return <div className="card p-8 text-center text-muted">Loading emails…</div>;
  if (!emails.length)
    return (
      <div className="card p-8 text-center">
        <p className="font-medium">No {mode} emails yet</p>
        <p className="mt-1 text-sm text-muted">Your {mode} emails will appear here.</p>
      </div>
    );
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
          <tr>
            <th className="px-5 py-3 font-medium">Email</th>
            <th className="px-5 py-3 font-medium">Subject</th>
            <th className="px-5 py-3 font-medium">{mode === 'sent' ? 'Sent time' : 'Scheduled time'}</th>
            <th className="px-5 py-3 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {emails.map((email) => (
            <tr key={email.id} className="border-b border-slate-100 last:border-0">
              <td className="px-5 py-4">{email.recipientEmail}</td>
              <td className="px-5 py-4 font-medium">{email.subject}</td>
              <td className="px-5 py-4 text-muted">
                {new Date(mode === 'sent' ? email.sentAt! : email.scheduledAt).toLocaleString()}
              </td>
              <td className="px-5 py-4">
                <StatusBadge status={email.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

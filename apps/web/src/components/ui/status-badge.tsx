import type { EmailStatus } from '../../types/email';
const styles: Record<EmailStatus, string> = {
  scheduled: 'bg-blue-50 text-blue-700',
  processing: 'bg-amber-50 text-amber-700',
  sent: 'bg-emerald-50 text-emerald-700',
  failed: 'bg-red-50 text-red-700',
};
export function StatusBadge({ status }: { status: EmailStatus }) {
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${styles[status]}`}>
      {status}
    </span>
  );
}

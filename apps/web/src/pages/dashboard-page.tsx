import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Filter, RefreshCw, Search, Star, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../api/client';
import { useAuth } from '../hooks/use-auth';
import type { ScheduledEmail } from '../types/email';
import { MailSidebar } from '../components/dashboard/mail-sidebar';
import { useLocation, useNavigate } from 'react-router-dom';
import { formatLocalDateTime } from '../utils/date';

type EmailList = { data: ScheduledEmail[]; total: number };

export function DashboardPage() {
  const auth = useAuth();
  const client = useQueryClient();
  const navigate = useNavigate();
  const sent = useLocation().pathname.includes('/sent');
  const [search, setSearch] = useState('');
  const [emailPendingDeletion, setEmailPendingDeletion] = useState<ScheduledEmail>();
  const searchTerm = search.trim();
  const list = useQuery<EmailList>({
    queryKey: ['emails', sent ? 'sent' : 'scheduled', searchTerm],
    queryFn: async () => {
      if (searchTerm) return (await api.get('/search', { params: { q: searchTerm } })).data;
      return (await api.get('/emails', { params: { status: sent ? 'sent' : 'scheduled' } })).data;
    },
    // BullMQ and the worker run independently of the browser. Polling keeps the
    // dashboard in sync when an email changes from scheduled to sent.
    refetchInterval: 3_000,
  });
  const scheduledCount = useQuery<EmailList>({
    queryKey: ['email-count', 'scheduled'],
    queryFn: async () => (await api.get('/emails', { params: { status: 'scheduled', pageSize: 1 } })).data,
    refetchInterval: 3_000,
  });
  const sentCount = useQuery<EmailList>({
    queryKey: ['email-count', 'sent'],
    queryFn: async () => (await api.get('/emails', { params: { status: 'sent', pageSize: 1 } })).data,
    refetchInterval: 3_000,
  });
  const slack = useQuery({
    queryKey: ['slack-connection'],
    queryFn: async () => (await api.get('/slack/connection')).data,
    retry: false,
  });
  async function logout() {
    await api.post('/auth/logout');
    client.clear();
    navigate('/login', { replace: true });
  }
  async function disconnectSlack() {
    try {
      await api.delete('/slack/connection');
      await client.invalidateQueries({ queryKey: ['slack-connection'] });
      toast.success('Slack disconnected');
    } catch {
      toast.error('Could not disconnect Slack');
    }
  }
  async function deleteEmail(emailId: string) {
    try {
      await api.delete(`/emails/${emailId}`);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['emails'] }),
        client.invalidateQueries({ queryKey: ['email-count'] }),
      ]);
      setEmailPendingDeletion(undefined);
      toast.success('Email record deleted');
    } catch (error: any) {
      toast.error(error.response?.data?.message ?? 'Could not delete email record');
    }
  }
  return (
    <main className="flex min-h-screen bg-white">
      <MailSidebar
        user={auth.data}
        counts={{ scheduled: scheduledCount.data?.total ?? 0, sent: sentCount.data?.total ?? 0 }}
        slackConnected={Boolean(slack.data)}
        onDisconnectSlack={disconnectSlack}
        onLogout={logout}
      />
      <section className="min-w-0 flex-1 px-5 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-7 max-w-[486px] flex-1 items-center gap-2 rounded-full bg-slate-50 px-3">
            <Search size={13} className="text-slate-400" />
            <input
              className="w-full bg-transparent text-[11px] outline-none placeholder:text-slate-400"
              placeholder="Search recipient or subject"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <button className="mail-icon-button">
            <Filter size={14} />
          </button>
          <button className="mail-icon-button" onClick={() => list.refetch()}>
            <RefreshCw size={14} />
          </button>
        </div>
        <div className="mt-5">
          {list.isLoading && <p className="px-4 text-xs text-slate-400">Loading emails…</p>}
          {list.isError && <p className="px-4 text-xs text-red-500">Could not load emails.</p>}
          {!list.isLoading && !list.data?.data.length && (
            <p className="px-4 text-xs text-slate-400">
              {searchTerm
                ? `No emails match “${searchTerm}”.`
                : `No ${sent ? 'sent' : 'scheduled'} emails yet.`}
            </p>
          )}
          {list.data?.data.map((email) => (
            <article
              key={email.id}
              className="flex min-h-10 items-center gap-3 border-b border-slate-100 px-4 py-3 text-[11px] hover:bg-slate-50"
            >
              <span className="w-[138px] shrink-0 font-medium">To: {email.recipientEmail}</span>
              <span
                className={`rounded-full px-2 py-1 text-[9px] ${email.status === 'sent' ? 'bg-slate-100 text-slate-500' : 'bg-orange-50 text-orange-600'}`}
              >
                {email.status === 'sent'
                  ? `Sent ${formatLocalDateTime(email.sentAt ?? email.scheduledAt)}`
                  : formatLocalDateTime(email.scheduledAt)}
              </span>
              <span className="truncate font-medium">
                {email.subject}{' '}
                <span className="font-normal text-slate-400">
                  -{' '}
                  {email.status === 'failed'
                    ? email.lastError
                    : email.status === 'sent'
                      ? 'Delivered through ReachInbox scheduler'
                      : 'This email is queued for delivery...'}
                </span>
              </span>
              <Star size={14} className="ml-auto shrink-0 text-slate-300" />
              {(email.status === 'scheduled' || email.status === 'sent' || email.status === 'failed') && (
                <button
                  onClick={() => setEmailPendingDeletion(email)}
                  className="mail-icon-button shrink-0 hover:text-red-600"
                  aria-label={`Delete email to ${email.recipientEmail}`}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </article>
          ))}
        </div>
      </section>
      {emailPendingDeletion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/30 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-email-title"
            className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl"
          >
            <h2 id="delete-email-title" className="text-base font-semibold text-slate-900">
              Delete email?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {emailPendingDeletion.status === 'scheduled'
                ? `The scheduled email to ${emailPendingDeletion.recipientEmail} will be cancelled and cannot be sent.`
                : `The email record for ${emailPendingDeletion.recipientEmail} will be permanently removed.`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEmailPendingDeletion(undefined)}
                className="rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => deleteEmail(emailPendingDeletion.id)}
                className="rounded-md bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-700"
              >
                Delete email
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

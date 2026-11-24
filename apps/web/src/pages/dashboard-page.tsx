import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Filter, RefreshCw, Search, Star } from 'lucide-react';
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
  const searchTerm = search.trim();
  const list = useQuery<EmailList>({
    queryKey: ['emails', sent ? 'sent' : 'scheduled', searchTerm],
    queryFn: async () => {
      if (searchTerm) return (await api.get('/search', { params: { q: searchTerm } })).data;
      return (await api.get('/emails', { params: { status: sent ? 'sent' : 'scheduled' } })).data;
    },
  });
  const scheduledCount = useQuery<EmailList>({
    queryKey: ['email-count', 'scheduled'],
    queryFn: async () => (await api.get('/emails', { params: { status: 'scheduled', pageSize: 1 } })).data,
  });
  const sentCount = useQuery<EmailList>({
    queryKey: ['email-count', 'sent'],
    queryFn: async () => (await api.get('/emails', { params: { status: 'sent', pageSize: 1 } })).data,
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
  return (
    <main className="flex min-h-screen bg-white">
      <MailSidebar
        user={auth.data}
        counts={{ scheduled: scheduledCount.data?.total ?? 0, sent: sentCount.data?.total ?? 0 }}
        slackConnected={Boolean(slack.data)}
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
                {email.status === 'sent' ? 'Sent' : formatLocalDateTime(email.scheduledAt)}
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
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

import { ChevronDown, Clock3, PenLine, Send, Settings } from 'lucide-react';
import type { User } from '../../types/email';
import { Link, useLocation } from 'react-router-dom';

export function MailSidebar({
  user,
  counts,
  slackConnected,
  onDisconnectSlack,
  onLogout,
}: {
  user?: User | null;
  counts: { scheduled: number; sent: number };
  slackConnected: boolean;
  onDisconnectSlack: () => void;
  onLogout: () => void;
}) {
  const { pathname } = useLocation();
  const sent = pathname.includes('/sent');
  return (
    <aside className="flex w-[204px] shrink-0 flex-col border-r border-slate-100 px-2 py-4">
      <div className="px-2 text-[27px] font-black tracking-[-3px]">OMQ</div>
      <div className="mt-2 flex items-center gap-2 rounded-xl bg-slate-50 px-2 py-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-medium text-slate-700">
          {user?.name?.slice(0, 1) ?? 'U'}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] font-medium">{user?.name ?? 'Loading...'}</p>
          <p className="truncate text-[9px] text-slate-400">{user?.email}</p>
        </div>
        <ChevronDown size={14} className="text-slate-400" />
      </div>
      <Link
        to="/compose"
        className="mt-2 flex h-7 items-center justify-center gap-2 rounded-full border border-emerald-500 text-[11px] font-medium text-emerald-600 hover:bg-emerald-50"
      >
        <PenLine size={12} />
        Compose
      </Link>
      <p className="mb-1 mt-6 px-3 text-[9px] font-medium uppercase tracking-wide text-slate-400">Core</p>
      <nav className="space-y-1">
        <Link
          to="/dashboard"
          className={`flex items-center justify-between rounded-lg px-3 py-2 text-[11px] ${!sent ? 'bg-emerald-50 font-medium text-slate-800' : 'text-slate-600 hover:bg-slate-50'}`}
        >
          <span className="flex items-center gap-2">
            <Clock3 size={13} />
            Scheduled
          </span>
          <span>{counts.scheduled}</span>
        </Link>
        <Link
          to="/dashboard/sent"
          className={`flex items-center justify-between rounded-lg px-3 py-2 text-[11px] ${sent ? 'bg-emerald-50 font-medium text-slate-800' : 'text-slate-600 hover:bg-slate-50'}`}
        >
          <span className="flex items-center gap-2">
            <Send size={13} />
            Sent
          </span>
          <span>{counts.sent}</span>
        </Link>
      </nav>
      <div className="mt-auto border-t border-slate-100 pt-3">
        {slackConnected ? (
          <button
            onClick={onDisconnectSlack}
            className="flex items-center gap-2 px-3 py-2 text-[11px] text-emerald-600 hover:text-red-600"
          >
            <Settings size={13} />
            Disconnect Slack
          </button>
        ) : (
          <a
            href="/api/slack/connect"
            className="flex items-center gap-2 px-3 py-2 text-[11px] text-slate-500 hover:text-emerald-600"
          >
            <Settings size={13} />
            Connect Slack
          </a>
        )}
        <button onClick={onLogout} className="px-3 text-[11px] text-slate-400 hover:text-slate-700">
          Logout
        </button>
      </div>
    </aside>
  );
}

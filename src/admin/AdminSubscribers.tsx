import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Mail,
  Search,
  Download,
  Copy,
  Check,
  RefreshCw,
  UserPlus,
  Trash2,
  Bell,
  BellOff,
  AlertCircle,
  CheckCircle2,
  Users,
} from 'lucide-react';
import { getAuthHeaders } from '../lib/supabase';

interface SubscriberRecord {
  email: string;
  status: 'active' | 'unsubscribed';
  subscribed_at: string | null;
  resubscribed_at?: string | null;
  unsubscribed_at?: string | null;
  unsubscribe_reason?: string;
  source?: string;
}

const escapeCsvCell = (value: string | null | undefined): string => {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
};

const formatDate = (iso?: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const AdminSubscribers: React.FC = () => {
  const [subscribers, setSubscribers] = useState<SubscriberRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'unsubscribed'>('all');
  const [newEmail, setNewEmail] = useState('');
  const [adding, setAdding] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const fetchSubscribers = async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/subscribers', { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not load subscribers.');
      }
      setSubscribers(Array.isArray(data.subscribers) ? data.subscribers : []);
    } catch (err: any) {
      showNotice('error', err.message || 'Failed to load subscribers.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSubscribers();
  }, []);

  const summary = useMemo(() => {
    const active = subscribers.filter((s) => s.status !== 'unsubscribed').length;
    return {
      total: subscribers.length,
      active,
      unsubscribed: subscribers.length - active,
    };
  }, [subscribers]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return subscribers.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (q && !s.email.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [subscribers, searchQuery, statusFilter]);

  const handleAddSubscriber = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newEmail.trim().toLowerCase();
    if (!clean) return;

    setAdding(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/subscribers', {
        method: 'POST',
        headers,
        body: JSON.stringify({ email: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not add subscriber.');
      }
      setSubscribers(data.subscribers || []);
      setNewEmail('');
      showNotice('success', `Added ${clean} to Aleez Circle.`);
    } catch (err: any) {
      showNotice('error', err.message || 'Could not add subscriber.');
    } finally {
      setAdding(false);
    }
  };

  const handleToggleStatus = async (sub: SubscriberRecord) => {
    const nextStatus = sub.status === 'active' ? 'unsubscribed' : 'active';
    setBusyEmail(sub.email);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/subscribers', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ email: sub.email, status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not update subscriber status.');
      }
      setSubscribers(data.subscribers || []);
      showNotice(
        'success',
        nextStatus === 'active'
          ? `Reactivated ${sub.email}.`
          : `Marked ${sub.email} as unsubscribed.`
      );
    } catch (err: any) {
      showNotice('error', err.message || 'Update failed.');
    } finally {
      setBusyEmail(null);
    }
  };

  const handleDelete = async (email: string) => {
    if (!window.confirm(`Permanently remove "${email}" from your subscriber list?`)) return;
    setBusyEmail(email);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/subscribers', {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not delete subscriber.');
      }
      setSubscribers(data.subscribers || []);
      showNotice('success', `Removed ${email}.`);
    } catch (err: any) {
      showNotice('error', err.message || 'Delete failed.');
    } finally {
      setBusyEmail(null);
    }
  };

  const handleCopyActiveEmails = async () => {
    const activeEmails = subscribers
      .filter((s) => s.status !== 'unsubscribed')
      .map((s) => s.email)
      .join(', ');
    if (!activeEmails) {
      showNotice('error', 'No active subscriber emails to copy.');
      return;
    }
    try {
      await navigator.clipboard.writeText(activeEmails);
      setCopied(true);
      showNotice('success', `Copied ${summary.active} active emails.`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showNotice('error', 'Clipboard copy failed. Use Export CSV instead.');
    }
  };

  const handleExportCsv = () => {
    if (subscribers.length === 0) {
      showNotice('error', 'No subscribers to export.');
      return;
    }
    const header = ['Email', 'Status', 'Subscribed At', 'Resubscribed At', 'Unsubscribed At', 'Reason', 'Source'];
    const rows = subscribers.map((s) => [
      escapeCsvCell(s.email),
      escapeCsvCell(s.status),
      escapeCsvCell(s.subscribed_at || ''),
      escapeCsvCell(s.resubscribed_at || ''),
      escapeCsvCell(s.unsubscribed_at || ''),
      escapeCsvCell(s.unsubscribe_reason || ''),
      escapeCsvCell(s.source || ''),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aleez-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 text-black">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-luxury-border pb-5">
        <div>
          <span className="text-[11px] uppercase tracking-[0.22em] text-stone-500 font-mono font-medium">
            Aleez Parfums Circle
          </span>
          <h1 className="font-serif text-2xl sm:text-3xl text-black font-normal mt-1">
            Newsletter Subscribers
          </h1>
          <p className="text-xs text-stone-500 font-light mt-1">
            Manage VIP circle members who receive new release announcements. To send a release email, use the bell icon on any item in{' '}
            <Link to="/admin/products" className="text-black underline font-medium">
              Products
            </Link>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={fetchSubscribers}
            disabled={loading}
            className="px-3 py-2 bg-white border border-neutral-300 hover:border-black rounded-lg text-xs uppercase tracking-wider font-medium flex items-center space-x-1.5 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleCopyActiveEmails}
            className="px-3 py-2 bg-white border border-neutral-300 hover:border-black rounded-lg text-xs uppercase tracking-wider font-medium flex items-center space-x-1.5 transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Active'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 bg-black hover:bg-neutral-800 text-white rounded-lg text-xs uppercase tracking-wider font-semibold flex items-center space-x-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Notification */}
      {notice && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center space-x-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* KPI Summary */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white border border-luxury-border rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-stone-500 font-medium">
            <span>Total</span>
            <Users className="w-4 h-4 text-stone-400" />
          </div>
          <p className="font-mono text-2xl sm:text-3xl font-semibold text-black mt-2">
            {summary.total}
          </p>
        </div>
        <div className="bg-white border border-luxury-border rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-emerald-700 font-medium">
            <span>Active</span>
            <Bell className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="font-mono text-2xl sm:text-3xl font-semibold text-emerald-800 mt-2">
            {summary.active}
          </p>
        </div>
        <div className="bg-white border border-luxury-border rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-stone-500 font-medium">
            <span>Unsubscribed</span>
            <BellOff className="w-4 h-4 text-stone-400" />
          </div>
          <p className="font-mono text-2xl sm:text-3xl font-semibold text-stone-700 mt-2">
            {summary.unsubscribed}
          </p>
        </div>
      </div>

      {/* Add Subscriber + Filters */}
      <div className="bg-white border border-luxury-border rounded-xl p-4 sm:p-5 space-y-4">
        <form onSubmit={handleAddSubscriber} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Mail className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="Add or reactivate subscriber email..."
              className="w-full pl-9 pr-3 py-2 bg-neutral-50 border border-neutral-300 rounded-lg text-xs focus:outline-none focus:border-black"
            />
          </div>
          <button
            type="submit"
            disabled={adding}
            className="px-4 py-2 bg-black hover:bg-neutral-800 text-white rounded-lg text-xs uppercase tracking-wider font-semibold flex items-center justify-center space-x-1.5 disabled:opacity-50"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{adding ? 'Adding...' : 'Add Subscriber'}</span>
          </button>
        </form>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-neutral-200">
          <div className="flex items-center gap-1.5">
            {(['all', 'active', 'unsubscribed'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 rounded-md text-xs uppercase tracking-wider font-medium transition-colors ${
                  statusFilter === tab
                    ? 'bg-black text-white'
                    : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="relative sm:w-64">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search email..."
              className="w-full pl-8 pr-3 py-1.5 bg-neutral-50 border border-neutral-300 rounded-lg text-xs focus:outline-none focus:border-black"
            />
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-luxury-border rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-xs text-stone-500 flex flex-col items-center space-y-2">
            <div className="w-6 h-6 border-2 border-black border-t-transparent rounded-full animate-spin" />
            <span>Loading subscribers...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Mail className="w-8 h-8 text-stone-300 mx-auto" />
            <p className="font-serif text-lg text-black">No subscribers match</p>
            <p className="text-xs text-stone-500 font-light">
              {subscribers.length === 0
                ? 'Visitors who enter their email in the homepage newsletter section will appear here.'
                : 'Try clearing your search or switching the status filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[10px] uppercase tracking-widest text-stone-500 font-mono">
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Subscribed</th>
                  <th className="py-3 px-4">Details</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {filtered.map((sub) => {
                  const isBusy = busyEmail === sub.email;
                  return (
                    <tr key={sub.email} className="hover:bg-neutral-50/70 transition-colors">
                      <td className="py-3 px-4 font-medium text-black whitespace-nowrap">
                        {sub.email}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] uppercase tracking-wider font-semibold ${
                            sub.status === 'active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-neutral-200 text-neutral-700'
                          }`}
                        >
                          {sub.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-stone-600 font-mono whitespace-nowrap">
                        {formatDate(sub.subscribed_at)}
                      </td>
                      <td className="py-3 px-4 text-stone-500 font-light">
                        {sub.status === 'unsubscribed'
                          ? `Unsubscribed ${formatDate(sub.unsubscribed_at)}${sub.unsubscribe_reason ? ` • ${sub.unsubscribe_reason}` : ''}`
                          : sub.resubscribed_at
                          ? `Resubscribed ${formatDate(sub.resubscribed_at)}`
                          : sub.source === 'admin'
                          ? 'Added by admin'
                          : 'Homepage signup'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleStatus(sub)}
                          className="px-2.5 py-1 border border-neutral-300 hover:border-black rounded text-[11px] font-medium transition-colors disabled:opacity-50"
                        >
                          {sub.status === 'active' ? 'Unsubscribe' : 'Reactivate'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(sub.email)}
                          className="p-1.5 text-stone-400 hover:text-red-600 transition-colors align-middle disabled:opacity-50"
                          title={`Remove ${sub.email}`}
                          aria-label={`Remove ${sub.email}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

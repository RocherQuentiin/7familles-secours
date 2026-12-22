import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { UserPlus, Copy, Check, Ban, RefreshCw } from 'lucide-react';

interface InviteRow {
  id: string;
  role: 'admin' | 'trainer';
  invited_email: string | null;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export function InviteManager() {
  const [role, setRole] = useState<'trainer' | 'admin'>('trainer');
  const [invitedEmail, setInvitedEmail] = useState('');
  const [expiresInHours, setExpiresInHours] = useState(48);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const loadInvites = async () => {
    setLoadingList(true);
    const { data, error: fetchErr } = await supabase
      .from('invites')
      .select('id, role, invited_email, expires_at, used_at, revoked_at, created_at')
      .order('created_at', { ascending: false })
      .limit(30);

    if (!fetchErr && data) {
      setInvites(data as InviteRow[]);
    }
    setLoadingList(false);
  };

  useEffect(() => {
    loadInvites();
  }, []);

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setGeneratedUrl(null);
    setCopied(false);
    setCreating(true);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        throw new Error('Session expirée, reconnecte-toi.');
      }

      const fnUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/invites/create`;
      const res = await fetch(fnUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          role,
          invitedEmail: invitedEmail.trim() || null,
          expiresInHours,
          appUrl: window.location.origin,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Impossible de créer l’invitation.');
      }

      setGeneratedUrl(data.inviteUrl);
      setInvitedEmail('');
      await loadInvites();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async () => {
    if (!generatedUrl) return;
    await navigator.clipboard.writeText(generatedUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRevoke = async (id: string) => {
    const { error: revErr } = await supabase
      .from('invites')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id)
      .is('used_at', null);

    if (revErr) {
      setError(revErr.message);
      return;
    }
    await loadInvites();
  };

  const getStatusBadge = (inv: InviteRow) => {
    if (inv.revoked_at) return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">Révoquée</span>;
    if (inv.used_at) return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">Utilisée</span>;
    if (new Date(inv.expires_at).getTime() <= Date.now()) {
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-600">Expirée</span>;
    }
    return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">Active</span>;
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleCreateInvite} className="bg-white rounded-2xl p-4 shadow-md space-y-3">
        <div className="flex items-center gap-2 text-sss-navy">
          <UserPlus size={18} className="text-sss-gold" />
          <h3 className="text-sm font-black uppercase tracking-wide">Créer un lien d’invitation</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as 'trainer' | 'admin')}
            className="p-2.5 bg-sss-surface border border-slate-300 rounded-xl text-xs font-bold text-sss-navy-dark"
          >
            <option value="trainer">Formateur (trainer)</option>
            <option value="admin">Administrateur (admin)</option>
          </select>

          <input
            type="email"
            placeholder="Email verrouillé (optionnel)"
            value={invitedEmail}
            onChange={(e) => setInvitedEmail(e.target.value)}
            className="p-2.5 bg-sss-surface border border-slate-300 rounded-xl text-xs"
          />

          <select
            value={expiresInHours}
            onChange={(e) => setExpiresInHours(Number(e.target.value))}
            className="p-2.5 bg-sss-surface border border-slate-300 rounded-xl text-xs font-bold text-sss-navy-dark"
          >
            <option value={24}>Expire dans 24h</option>
            <option value={48}>Expire dans 48h</option>
            <option value={168}>Expire dans 7 jours</option>
          </select>
        </div>

        {error && (
          <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={creating}
          className="w-full py-2.5 bg-sss-gold hover:bg-sss-gold-hover text-sss-navy-dark font-black rounded-xl text-xs uppercase tracking-wide disabled:opacity-50"
        >
          {creating ? 'Génération...' : 'Générer le lien d’invitation'}
        </button>

        {generatedUrl && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
            <p className="text-[11px] font-bold text-emerald-800">
              Lien à envoyer (affiché une seule fois, le jeton n’est pas stocké en clair) :
            </p>
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={generatedUrl}
                className="flex-1 px-2.5 py-1.5 bg-white border border-emerald-300 rounded-lg text-xs font-mono"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="px-3 py-1.5 bg-sss-navy text-white rounded-lg text-xs font-bold flex items-center gap-1"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? 'Copié' : 'Copier'}
              </button>
            </div>
          </div>
        )}
      </form>

      <div className="bg-white rounded-2xl p-4 shadow-md space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-black uppercase tracking-wide text-sss-navy">
            Invitations récentes
          </h4>
          <button
            type="button"
            onClick={loadInvites}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
            title="Actualiser"
          >
            <RefreshCw size={13} className={loadingList ? 'animate-spin' : ''} />
          </button>
        </div>

        {invites.length === 0 ? (
          <p className="text-xs text-slate-400">Aucune invitation pour le moment.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {invites.map((inv) => {
              const canRevoke =
                !inv.revoked_at && !inv.used_at && new Date(inv.expires_at).getTime() > Date.now();
              return (
                <div key={inv.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-sss-navy-dark truncate">
                      {inv.invited_email || 'Tout e-mail'} •{' '}
                      <span className="uppercase text-sss-blue">{inv.role}</span>
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Expire le {new Date(inv.expires_at).toLocaleString('fr-FR')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {getStatusBadge(inv)}
                    {canRevoke && (
                      <button
                        type="button"
                        onClick={() => handleRevoke(inv.id)}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                        title="Révoquer"
                      >
                        <Ban size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
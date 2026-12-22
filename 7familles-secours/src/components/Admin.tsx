import { useState, useEffect, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { getCurrentUserRole, logAudit, type UserRole } from '../lib/audit';
import type { Card, Family } from '../types';
import {
  Lock,
  Upload,
  Check,
  X,
  MessageSquarePlus,
  Clock,
  CheckCircle2,
  XCircle,
  ArrowLeft,
  BarChart3,
  TrendingUp,
  AlertTriangle,
  RefreshCw,
  LogOut,
  BookOpen,
  Download,
  Plus,
  Save,
  Search,
  Trash2,
  ScrollText,
} from 'lucide-react';

interface SynonymRequest {
  id: string;
  family_id: string;
  raw_term: string;
  normalized_term: string;
  status: 'pending' | 'accepted' | 'rejected';
  card_id: string | null;
  created_at: string;
}

interface ActionLog {
  id?: string;
  room_id: string | null;
  family_id: string | null;
  card_id: string | null;
  action_type: 'ask_success' | 'ask_miss' | 'good_draw' | 'qcm_error' | string;
  created_at?: string;
}

interface AuditLog {
  id: string;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  details: string | null;
  created_at: string;
}

export function Admin({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [role, setRole] = useState<UserRole | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<'requests' | 'kpi' | 'catalog' | 'import' | 'audit'>(
    'requests'
  );

  // État import JSON
  const [status, setStatus] = useState<string>('');

  // Données globales
  const [families, setFamilies] = useState<Family[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [requests, setRequests] = useState<SynonymRequest[]>([]);
  const [actions, setActions] = useState<ActionLog[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [roomModeMap, setRoomModeMap] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<'pending' | 'accepted' | 'rejected'>('pending');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Filtres KPI
  const [kpiPeriod, setKpiPeriod] = useState<'all' | '7d' | '30d'>('all');
  const [kpiMode, setKpiMode] = useState<'all' | 'choice' | 'qcm' | 'expert'>('all');

  // Sélections locales par demande
  const [selectedCardByReq, setSelectedCardByReq] = useState<Record<string, string>>({});
  const [editedTermByReq, setEditedTermByReq] = useState<Record<string, string>>({});

  // États pour l'onglet Catalogue
  const [catalogFamilyFilter, setCatalogFamilyFilter] = useState<string>('all');
  const [catalogSearch, setCatalogSearch] = useState<string>('');
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState<string>('');
  const [editHint, setEditHint] = useState<string>('');
  const [newSynonym, setNewSynonym] = useState<string>('');
  const [savingCard, setSavingCard] = useState<boolean>(false);

  // Restaure automatiquement la session admin / dev si déjà connecté
  useEffect(() => {
    const checkSession = async () => {
      const actor = await getCurrentUserRole();
      if (actor && (actor.role === 'admin' || actor.role === 'dev')) {
        setRole(actor.role);
        setIsUnlocked(true);
      }
    };
    checkSession();
  }, []);

  const loadData = async () => {
    setLoading(true);
    const [
      { data: fams },
      { data: crds },
      { data: reqs },
      { data: acts },
      { data: rms },
      { data: logs },
    ] = await Promise.all([
      supabase.from('families').select('*'),
      supabase.from('cards').select('*'),
      supabase.from('synonym_requests').select('*').order('created_at', { ascending: false }),
      supabase.from('actions').select('*'),
      supabase.from('rooms').select('id, mode'),
      supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    if (fams) setFamilies(fams);
    if (crds) setCards(crds);
    if (reqs) {
      setRequests(reqs as SynonymRequest[]);
      const terms: Record<string, string> = {};
      for (const r of reqs) {
        terms[r.id] = r.raw_term;
      }
      setEditedTermByReq((prev) => ({ ...terms, ...prev }));
    }
    if (acts) setActions(acts as ActionLog[]);
    if (rms) {
      const map: Record<string, string> = {};
      for (const r of rms) map[r.id] = r.mode;
      setRoomModeMap(map);
    }
    if (logs) setAuditLogs(logs as AuditLog[]);
    setLoading(false);
  };

  useEffect(() => {
    if (isUnlocked) loadData();
  }, [isUnlocked]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error || !data.user) {
      setAuthError('Email ou mot de passe incorrect.');
      setAuthLoading(false);
      return;
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', data.user.id)
      .maybeSingle();

    if (!profile?.role || !['admin', 'dev'].includes(profile.role)) {
      await supabase.auth.signOut();
      setAuthError("Ce compte n'a pas les droits administrateur.");
      setAuthLoading(false);
      return;
    }

    setRole(profile.role as UserRole);
    setIsUnlocked(true);
    setAuthLoading(false);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setIsUnlocked(false);
    setRole(null);
    setEmail('');
    setPassword('');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const json = JSON.parse(text);

      const familiesToUpsert = json.families.map((f: any) => ({
        id: f.id,
        name: f.name,
        color: f.color || '#3b82f6',
      }));

      const cardsToUpsert = json.families.flatMap((f: any) =>
        f.cards.map((c: any) => ({
          id: c.id,
          family_id: f.id,
          title: c.title,
          synonyms: c.synonyms || [],
          image_url: c.image || null,
          hint: c.hint || null,
        }))
      );

      const { error: famErr } = await supabase.from('families').upsert(familiesToUpsert);
      if (famErr) throw famErr;

      const { error: cardErr } = await supabase.from('cards').upsert(cardsToUpsert);
      if (cardErr) throw cardErr;

      await logAudit(
        'JSON_IMPORT',
        `Import de ${familiesToUpsert.length} famille(s) et ${cardsToUpsert.length} carte(s).`
      );

      setStatus(
        `Succès : ${familiesToUpsert.length} familles et ${cardsToUpsert.length} cartes importées.`
      );
      loadData();
    } catch (err: any) {
      setStatus(`Erreur : ${err.message}`);
    }
  };

  const handleAccept = async (req: SynonymRequest) => {
    const targetCardId = selectedCardByReq[req.id];
    const termToAdd = (editedTermByReq[req.id] ?? req.raw_term).trim();
    if (!targetCardId || !termToAdd) return;

    setBusyId(req.id);
    try {
      const card = cards.find((c) => c.id === targetCardId);
      const currentSynonyms = card?.synonyms || [];

      const alreadyExists = currentSynonyms.some(
        (s) => s.toLowerCase().trim() === termToAdd.toLowerCase()
      );
      const updatedSynonyms = alreadyExists ? currentSynonyms : [...currentSynonyms, termToAdd];

      const { error: cardErr } = await supabase
        .from('cards')
        .update({ synonyms: updatedSynonyms })
        .eq('id', targetCardId);
      if (cardErr) throw cardErr;

      const { error: reqErr } = await supabase
        .from('synonym_requests')
        .update({ status: 'accepted', card_id: targetCardId })
        .eq('id', req.id);
      if (reqErr) throw reqErr;

      await logAudit(
        'SYNONYM_ACCEPTED',
        `Synonyme "${termToAdd}" ajouté à la carte "${card?.title || targetCardId}" (${targetCardId}).`
      );

      setCards((prev) =>
        prev.map((c) => (c.id === targetCardId ? { ...c, synonyms: updatedSynonyms } : c))
      );
      setRequests((prev) =>
        prev.map((r) =>
          r.id === req.id ? { ...r, status: 'accepted', card_id: targetCardId } : r
        )
      );
    } catch (err: any) {
      alert(`Erreur lors de la validation : ${err.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (req: SynonymRequest) => {
    setBusyId(req.id);
    try {
      const { error } = await supabase
        .from('synonym_requests')
        .update({ status: 'rejected' })
        .eq('id', req.id);
      if (error) throw error;

      await logAudit(
        'SYNONYM_REJECTED',
        `Synonyme "${req.raw_term}" refusé pour la famille "${req.family_id}".`
      );

      setRequests((prev) =>
        prev.map((r) => (r.id === req.id ? { ...r, status: 'rejected' } : r))
      );
    } catch (err: any) {
      alert(`Erreur lors du refus : ${err.message}`);
    } finally {
      setBusyId(null);
    }
  };

  // Fonctions onglet Catalogue
  const startEditCard = (card: Card) => {
    setEditingCardId(card.id);
    setEditTitle(card.title);
    setEditHint(card.hint || '');
    setNewSynonym('');
  };

  const handleSaveCard = async (card: Card) => {
    if (!editTitle.trim()) return;
    setSavingCard(true);
    const { error } = await supabase
      .from('cards')
      .update({ title: editTitle.trim(), hint: editHint.trim() || null })
      .eq('id', card.id);

    if (error) {
      alert(`Erreur : ${error.message}`);
    } else {
      await logAudit('CARD_UPDATED', `Carte "${card.id}" mise à jour : "${editTitle.trim()}".`);
      setCards((prev) =>
        prev.map((c) =>
          c.id === card.id
            ? { ...c, title: editTitle.trim(), hint: editHint.trim() || null }
            : c
        )
      );
      setEditingCardId(null);
    }
    setSavingCard(false);
  };

  const handleAddSynonym = async (card: Card) => {
    const term = newSynonym.trim();
    if (!term) return;
    const current = card.synonyms || [];
    if (current.some((s) => s.toLowerCase().trim() === term.toLowerCase())) {
      setNewSynonym('');
      return;
    }
    const updated = [...current, term];
    const { error } = await supabase.from('cards').update({ synonyms: updated }).eq('id', card.id);
    if (!error) {
      await logAudit(
        'SYNONYM_ADDED',
        `Synonyme "${term}" ajouté manuellement à "${card.title}" (${card.id}).`
      );
      setCards((prev) => prev.map((c) => (c.id === card.id ? { ...c, synonyms: updated } : c)));
      setNewSynonym('');
    } else {
      alert(`Erreur : ${error.message}`);
    }
  };

  const handleRemoveSynonym = async (card: Card, synToRemove: string) => {
    const updated = (card.synonyms || []).filter((s) => s !== synToRemove);
    const { error } = await supabase.from('cards').update({ synonyms: updated }).eq('id', card.id);
    if (!error) {
      await logAudit(
        'SYNONYM_REMOVED',
        `Synonyme "${synToRemove}" retiré de "${card.title}" (${card.id}).`
      );
      setCards((prev) => prev.map((c) => (c.id === card.id ? { ...c, synonyms: updated } : c)));
    } else {
      alert(`Erreur : ${error.message}`);
    }
  };

  const handleExportJson = () => {
    const payload = {
      version: '1.0',
      exported_at: new Date().toISOString(),
      families: families.map((f) => ({
        id: f.id,
        name: f.name,
        color: f.color,
        cards: cards
          .filter((c) => c.family_id === f.id)
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((c) => ({
            id: c.id,
            title: c.title,
            synonyms: c.synonyms || [],
            image: c.image_url,
            hint: c.hint,
          })),
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sss-cartes-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return cards
      .filter((c) => catalogFamilyFilter === 'all' || c.family_id === catalogFamilyFilter)
      .filter(
        (c) =>
          !q ||
          c.title.toLowerCase().includes(q) ||
          (c.synonyms || []).some((s) => s.toLowerCase().includes(q))
      )
      .sort((a, b) => a.family_id.localeCompare(b.family_id) || a.id.localeCompare(b.id));
  }, [cards, catalogFamilyFilter, catalogSearch]);

  const counts = useMemo(
    () => ({
      pending: requests.filter((r) => r.status === 'pending').length,
      accepted: requests.filter((r) => r.status === 'accepted').length,
      rejected: requests.filter((r) => r.status === 'rejected').length,
    }),
    [requests]
  );

  const filteredRequests = useMemo(
    () => requests.filter((r) => r.status === filter),
    [requests, filter]
  );

  // Actions filtrées par période et par mode
  const filteredActions = useMemo(() => {
    const now = Date.now();
    return actions.filter((a) => {
      if (kpiPeriod !== 'all' && a.created_at) {
        const days = kpiPeriod === '7d' ? 7 : 30;
        const cutoff = now - days * 24 * 60 * 60 * 1000;
        if (new Date(a.created_at).getTime() < cutoff) return false;
      }
      if (kpiMode !== 'all') {
        const mode = a.room_id ? roomModeMap[a.room_id] : undefined;
        if (mode !== kpiMode) return false;
      }
      return true;
    });
  }, [actions, kpiPeriod, kpiMode, roomModeMap]);

  // Calculs KPI & Statistiques
  const kpi = useMemo(() => {
    const total = filteredActions.length;
    const success = filteredActions.filter((a) => a.action_type === 'ask_success').length;
    const goodDraws = filteredActions.filter((a) => a.action_type === 'good_draw').length;
    const misses = filteredActions.filter((a) => a.action_type === 'ask_miss').length;
    const qcmErrors = filteredActions.filter((a) => a.action_type === 'qcm_error').length;
    const askTotal = success + misses + goodDraws;
    const successRate = askTotal > 0 ? Math.round(((success + goodDraws) / askTotal) * 100) : 0;

    // Stats par famille
    const byFamily = families
      .map((fam) => {
        const famActs = filteredActions.filter((a) => a.family_id === fam.id);
        const famSuccess = famActs.filter(
          (a) => a.action_type === 'ask_success' || a.action_type === 'good_draw'
        ).length;
        const famQcmErr = famActs.filter((a) => a.action_type === 'qcm_error').length;
        const famTotal = famActs.length;
        const rate = famTotal > 0 ? Math.round((famSuccess / famTotal) * 100) : 0;
        return {
          id: fam.id,
          name: fam.name,
          color: fam.color || '#1D3A5F',
          total: famTotal,
          success: famSuccess,
          qcmErrors: famQcmErr,
          rate,
        };
      })
      .sort((a, b) => b.total - a.total);

    // Top erreurs QCM & signes ratés
    const cardErrorMap: Record<string, { qcm: number; miss: number }> = {};
    for (const a of filteredActions) {
      if (!a.card_id) continue;
      if (a.action_type === 'qcm_error' || a.action_type === 'ask_miss') {
        if (!cardErrorMap[a.card_id]) cardErrorMap[a.card_id] = { qcm: 0, miss: 0 };
        if (a.action_type === 'qcm_error') cardErrorMap[a.card_id].qcm += 1;
        if (a.action_type === 'ask_miss') cardErrorMap[a.card_id].miss += 1;
      }
    }

    const topMissedCards = Object.entries(cardErrorMap)
      .map(([cardId, stats]) => {
        const card = cards.find((c) => c.id === cardId);
        const fam = families.find((f) => f.id === card?.family_id);
        return {
          cardId,
          title: card?.title || cardId,
          familyName: fam?.name || '',
          familyColor: fam?.color || '#1D3A5F',
          qcm: stats.qcm,
          miss: stats.miss,
          total: stats.qcm + stats.miss,
        };
      })
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);

    return {
      total,
      success,
      goodDraws,
      misses,
      qcmErrors,
      successRate,
      byFamily,
      topMissedCards,
    };
  }, [filteredActions, families, cards]);

  const handleExportKpiCsv = async () => {
    const rows: string[][] = [
      ['Section', 'Nom', 'Famille', 'Actions / Total', 'Reussites', 'Taux (%)', 'Erreurs QCM', 'Pioches ratees'],
      [
        'Global',
        `Filtre: ${kpiPeriod} / ${kpiMode}`,
        '-',
        String(kpi.total),
        String(kpi.success + kpi.goodDraws),
        String(kpi.successRate),
        String(kpi.qcmErrors),
        String(kpi.misses),
      ],
      ...kpi.byFamily.map((f) => [
        'Famille',
        f.name,
        f.name,
        String(f.total),
        String(f.success),
        String(f.rate),
        String(f.qcmErrors),
        '-',
      ]),
      ...kpi.topMissedCards.map((c) => [
        'Top erreur',
        c.title,
        c.familyName,
        String(c.total),
        '-',
        '-',
        String(c.qcm),
        String(c.miss),
      ]),
    ];

    const csvContent =
      '\uFEFF' +
      rows.map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(';')).join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sss-kpi-${kpiPeriod}-${kpiMode}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    await logAudit('KPI_EXPORTED', `Export CSV des KPI (période: ${kpiPeriod}, mode: ${kpiMode}).`);
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // Écran de connexion
  if (!isUnlocked) {
    return (
      <form
        onSubmit={handleUnlock}
        className="max-w-md mx-auto p-6 bg-white rounded-3xl shadow-2xl border-t-4 border-sss-gold space-y-4"
      >
        <div className="flex items-center justify-center gap-2 text-sss-navy">
          <Lock size={22} className="text-sss-gold" />
          <h2 className="text-xl font-black">Administration SSS</h2>
        </div>
        <p className="text-xs text-slate-500 text-center">
          Connecte-toi avec ton compte administrateur ou développeur Supabase.
        </p>

        <input
          type="email"
          placeholder="Email admin"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="w-full p-3 bg-sss-surface border border-slate-300 rounded-xl text-sm text-sss-navy-dark focus:outline-none focus:ring-2 focus:ring-sss-gold"
        />
        <input
          type="password"
          placeholder="Mot de passe"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          className="w-full p-3 bg-sss-surface border border-slate-300 rounded-xl text-sm text-sss-navy-dark focus:outline-none focus:ring-2 focus:ring-sss-gold"
        />

        {authError && (
          <p className="text-xs font-bold text-sss-red bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-center">
            {authError}
          </p>
        )}

        <button
          type="submit"
          disabled={authLoading}
          className="w-full py-3 bg-sss-gold hover:bg-sss-gold-hover text-sss-navy-dark font-black rounded-xl shadow transition uppercase text-xs tracking-wide disabled:opacity-50"
        >
          {authLoading ? 'Connexion...' : 'Se connecter'}
        </button>
        <button
          type="button"
          onClick={onBack}
          className="w-full py-2 border border-slate-200 rounded-xl text-slate-600 text-xs font-semibold hover:bg-slate-50"
        >
          Retour à l'accueil
        </button>
      </form>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4 pb-8">
      {/* Header */}
      <div className="bg-sss-navy text-white rounded-3xl p-4 shadow-xl border-b-4 border-sss-gold space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="p-2 bg-white/10 hover:bg-white/20 rounded-full transition"
              title="Retour à l'accueil"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <h2 className="text-lg font-black leading-tight">Administration SSS</h2>
              <p className="text-[11px] text-sky-200">
                Rôle : <strong className="uppercase">{role}</strong> • {families.length} familles •{' '}
                {cards.length} cartes • {actions.length} actions
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={loadData}
              disabled={loading}
              title="Rafraîchir les données"
              className="p-2 bg-white/10 hover:bg-white/20 rounded-full transition disabled:opacity-50"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              onClick={handleLogout}
              title="Se déconnecter"
              className="p-2 bg-red-500/20 hover:bg-red-500/40 text-red-200 rounded-full transition"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>

        {/* Onglets */}
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveTab('requests')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 flex-shrink-0 transition ${
              activeTab === 'requests'
                ? 'bg-sss-gold text-sss-navy-dark'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <MessageSquarePlus size={14} />
            Demandes Expert
            {counts.pending > 0 && (
              <span className="px-1.5 py-0.5 bg-sss-red text-white rounded-full text-[10px] font-black leading-none">
                {counts.pending}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('kpi')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 flex-shrink-0 transition ${
              activeTab === 'kpi'
                ? 'bg-sss-gold text-sss-navy-dark'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <BarChart3 size={14} />
            KPI & Stats
          </button>
          <button
            onClick={() => setActiveTab('catalog')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 flex-shrink-0 transition ${
              activeTab === 'catalog'
                ? 'bg-sss-gold text-sss-navy-dark'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <BookOpen size={14} />
            Catalogue
          </button>
          <button
            onClick={() => setActiveTab('import')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 flex-shrink-0 transition ${
              activeTab === 'import'
                ? 'bg-sss-gold text-sss-navy-dark'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <Upload size={14} />
            Import JSON
          </button>
          <button
            onClick={() => setActiveTab('audit')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 flex-shrink-0 transition ${
              activeTab === 'audit'
                ? 'bg-sss-gold text-sss-navy-dark'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <ScrollText size={14} />
            Journal ({auditLogs.length})
          </button>
        </div>
      </div>

      {/* ONGLET 1 : DEMANDES EXPERT */}
      {activeTab === 'requests' && (
        <div className="space-y-3">
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            <button
              onClick={() => setFilter('pending')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 flex-shrink-0 transition ${
                filter === 'pending'
                  ? 'bg-sss-navy text-white shadow'
                  : 'bg-white text-slate-600 border border-slate-200'
              }`}
            >
              <Clock size={13} /> En attente ({counts.pending})
            </button>
            <button
              onClick={() => setFilter('accepted')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 flex-shrink-0 transition ${
                filter === 'accepted'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'bg-white text-slate-600 border border-slate-200'
              }`}
            >
              <CheckCircle2 size={13} /> Acceptées ({counts.accepted})
            </button>
            <button
              onClick={() => setFilter('rejected')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 flex-shrink-0 transition ${
                filter === 'rejected'
                  ? 'bg-sss-red text-white shadow'
                  : 'bg-white text-slate-600 border border-slate-200'
              }`}
            >
              <XCircle size={13} /> Refusées ({counts.rejected})
            </button>
          </div>

          {loading ? (
            <div className="bg-white rounded-2xl p-8 text-center text-sm text-slate-400 shadow">
              Chargement des demandes...
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="bg-white rounded-2xl p-8 text-center text-sm text-slate-400 shadow">
              Aucune demande dans cette catégorie.
            </div>
          ) : (
            filteredRequests.map((req) => {
              const fam = families.find((f) => f.id === req.family_id);
              const famCards = cards
                .filter((c) => c.family_id === req.family_id)
                .sort((a, b) => a.id.localeCompare(b.id));
              const selectedCardId = selectedCardByReq[req.id] || '';
              const linkedCard = cards.find((c) => c.id === req.card_id);
              const isBusy = busyId === req.id;

              return (
                <div
                  key={req.id}
                  className="bg-white rounded-2xl p-4 shadow-md border-l-4 space-y-3"
                  style={{ borderLeftColor: fam?.color || '#1D3A5F' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase text-white"
                      style={{ backgroundColor: fam?.color || '#1D3A5F' }}
                    >
                      {fam?.name || req.family_id}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400">
                      {formatDate(req.created_at)}
                    </span>
                  </div>

                  {req.status === 'pending' ? (
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-500">
                        Mot proposé (modifiable avant validation) :
                      </label>
                      <input
                        type="text"
                        value={editedTermByReq[req.id] ?? req.raw_term}
                        onChange={(e) =>
                          setEditedTermByReq((prev) => ({
                            ...prev,
                            [req.id]: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 bg-sss-surface border border-slate-300 rounded-xl text-sm font-bold text-sss-navy-dark focus:outline-none focus:ring-2 focus:ring-sss-gold"
                      />
                    </div>
                  ) : (
                    <p className="text-sm font-black text-sss-navy-dark">« {req.raw_term} »</p>
                  )}

                  {req.status === 'pending' ? (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold text-slate-500">
                        Clique sur la carte correspondante :
                      </p>
                      <div className="flex sm:grid sm:grid-cols-4 gap-2 overflow-x-auto pb-2 no-scrollbar">
                        {famCards.map((card) => {
                          const isPicked = selectedCardId === card.id;
                          return (
                            <button
                              key={card.id}
                              type="button"
                              onClick={() =>
                                setSelectedCardByReq((prev) => ({
                                  ...prev,
                                  [req.id]: card.id,
                                }))
                              }
                              className={`relative flex-shrink-0 w-[96px] sm:w-auto rounded-xl p-1.5 border-2 transition text-left ${
                                isPicked
                                  ? 'border-sss-gold bg-amber-50 shadow-md scale-[1.02]'
                                  : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                              }`}
                            >
                              {isPicked && (
                                <div className="absolute -top-1.5 -right-1.5 bg-sss-gold text-sss-navy-dark rounded-full p-0.5 shadow">
                                  <Check size={12} strokeWidth={3} />
                                </div>
                              )}
                              {card.image_url ? (
                                <img
                                  src={`/images/${card.image_url}`}
                                  alt={card.title}
                                  className="w-full h-24 object-contain rounded-lg mb-1"
                                />
                              ) : (
                                <div className="w-full h-24 bg-white rounded-lg flex items-center justify-center p-1 text-center mb-1">
                                  <span className="text-[10px] font-bold text-slate-700 leading-tight">
                                    {card.title}
                                  </span>
                                </div>
                              )}
                              <p className="text-[10px] font-bold text-sss-navy-dark leading-tight line-clamp-2">
                                {card.title}
                              </p>
                              <p className="text-[9px] text-slate-400 mt-0.5">
                                {card.synonyms?.length || 0} syn.
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex gap-2 pt-1">
                        <button
                          onClick={() => handleAccept(req)}
                          disabled={!selectedCardId || isBusy}
                          className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-xs uppercase tracking-wide flex items-center justify-center gap-1.5 shadow disabled:opacity-40 transition"
                        >
                          <Check size={15} /> Valider & Ajouter
                        </button>
                        <button
                          onClick={() => handleReject(req)}
                          disabled={isBusy}
                          className="px-4 py-2.5 bg-red-50 hover:bg-red-100 text-sss-red border border-red-200 font-bold rounded-xl text-xs flex items-center justify-center gap-1 transition"
                        >
                          <X size={15} /> Refuser
                        </button>
                      </div>
                    </div>
                  ) : (
                    req.status === 'accepted' &&
                    linkedCard && (
                      <div className="flex items-center gap-2.5 p-2 bg-emerald-50 border border-emerald-200 rounded-xl">
                        {linkedCard.image_url && (
                          <img
                            src={`/images/${linkedCard.image_url}`}
                            alt={linkedCard.title}
                            className="w-10 h-14 object-contain rounded"
                          />
                        )}
                        <div className="text-xs">
                          <p className="text-emerald-700 font-bold">Lié à :</p>
                          <p className="font-black text-sss-navy-dark">{linkedCard.title}</p>
                        </div>
                      </div>
                    )
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ONGLET 2 : KPI & STATISTIQUES */}
      {activeTab === 'kpi' && (
        <div className="space-y-4">
          {/* Barre de filtres KPI + Export CSV */}
          <div className="bg-white rounded-2xl p-3 shadow-md flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', '7d', '30d'] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setKpiPeriod(p)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
                    kpiPeriod === p ? 'bg-sss-navy text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {p === 'all' ? 'Tout' : p === '7d' ? '7 jours' : '30 jours'}
                </button>
              ))}

              <span className="text-slate-300 mx-1">|</span>

              {(['all', 'choice', 'qcm', 'expert'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setKpiMode(m)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
                    kpiMode === m ? 'bg-sss-gold text-sss-navy-dark' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {m === 'all'
                    ? 'Tous modes'
                    : m === 'choice'
                    ? 'Découverte'
                    : m === 'qcm'
                    ? 'QCM'
                    : 'Expert'}
                </button>
              ))}
            </div>

            <button
              onClick={handleExportKpiCsv}
              className="px-3 py-1.5 bg-sss-navy hover:bg-sss-navy-dark text-white rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition"
            >
              <Download size={13} /> Export CSV
            </button>
          </div>

          {/* 4 Chiffres clés */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-white rounded-2xl p-3.5 shadow border-b-4 border-sss-navy">
              <p className="text-[11px] font-bold text-slate-500">Actions totales</p>
              <p className="text-2xl font-black text-sss-navy mt-1">{kpi.total}</p>
            </div>
            <div className="bg-white rounded-2xl p-3.5 shadow border-b-4 border-emerald-500">
              <p className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                <TrendingUp size={12} className="text-emerald-600" /> Réussite
              </p>
              <p className="text-2xl font-black text-emerald-600 mt-1">{kpi.successRate}%</p>
            </div>
            <div className="bg-white rounded-2xl p-3.5 shadow border-b-4 border-sss-gold">
              <p className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                Bonnes pioches
              </p>
              <p className="text-2xl font-black text-amber-600 mt-1">{kpi.goodDraws}</p>
            </div>
            <div className="bg-white rounded-2xl p-3.5 shadow border-b-4 border-sss-red">
              <p className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                <AlertTriangle size={12} className="text-sss-red" /> Erreurs QCM
              </p>
              <p className="text-2xl font-black text-sss-red mt-1">{kpi.qcmErrors}</p>
            </div>
          </div>

          {/* Performance par famille */}
          <div className="bg-white rounded-2xl p-4 shadow-md space-y-3">
            <h3 className="text-sm font-black text-sss-navy uppercase tracking-wide">
              Activité & réussite par famille
            </h3>
            {kpi.byFamily.length === 0 ? (
              <p className="text-xs text-slate-400">Aucune donnée disponible.</p>
            ) : (
              <div className="space-y-3">
                {kpi.byFamily.map((f) => (
                  <div key={f.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-sss-navy-dark flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: f.color }}
                        />
                        {f.name}
                      </span>
                      <span className="text-[11px] text-slate-500 font-semibold">
                        {f.total} actions • <strong className="text-sss-navy">{f.rate}%</strong>
                        {f.qcmErrors > 0 && (
                          <span className="text-sss-red ml-1">({f.qcmErrors} err. QCM)</span>
                        )}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${f.rate}%`,
                          backgroundColor: f.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top des signes manqués / erreurs QCM */}
          <div className="bg-white rounded-2xl p-4 shadow-md space-y-3">
            <h3 className="text-sm font-black text-sss-navy uppercase tracking-wide">
              Signes les plus manqués / confondus
            </h3>
            {kpi.topMissedCards.length === 0 ? (
              <p className="text-xs text-slate-400">Aucune erreur enregistrée pour l'instant.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {kpi.topMissedCards.map((c) => (
                  <div
                    key={c.cardId}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-sss-navy-dark truncate">{c.title}</p>
                      <p className="text-[10px] text-slate-500">{c.familyName}</p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {c.qcm > 0 && (
                        <span className="px-2 py-0.5 bg-red-50 text-sss-red rounded-full text-[10px] font-bold">
                          {c.qcm} QCM
                        </span>
                      )}
                      {c.miss > 0 && (
                        <span className="px-2 py-0.5 bg-orange-50 text-orange-700 rounded-full text-[10px] font-bold">
                          {c.miss} pioches
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ONGLET 3 : CATALOGUE & EXPORT JSON */}
      {activeTab === 'catalog' && (
        <div className="space-y-3">
          <div className="bg-white rounded-2xl p-3.5 shadow-md space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  placeholder="Rechercher un signe ou un synonyme..."
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 bg-sss-surface border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-sss-gold"
                />
              </div>
              <button
                onClick={handleExportJson}
                className="px-3.5 py-2 bg-sss-navy hover:bg-sss-navy-dark text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
              >
                <Download size={14} /> Exporter JSON
              </button>
            </div>

            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              <button
                onClick={() => setCatalogFamilyFilter('all')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex-shrink-0 ${
                  catalogFamilyFilter === 'all'
                    ? 'bg-sss-navy text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                Toutes ({cards.length})
              </button>
              {families.map((fam) => (
                <button
                  key={fam.id}
                  onClick={() => setCatalogFamilyFilter(fam.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex-shrink-0 flex items-center gap-1 ${
                    catalogFamilyFilter === fam.id
                      ? 'bg-sss-navy text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: fam.color }} />
                  {fam.name}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            {filteredCatalog.map((card) => {
              const fam = families.find((f) => f.id === card.family_id);
              const isEditing = editingCardId === card.id;

              return (
                <div
                  key={card.id}
                  className="bg-white rounded-2xl p-3.5 shadow border-l-4 space-y-2.5"
                  style={{ borderLeftColor: fam?.color || '#1D3A5F' }}
                >
                  <div className="flex items-start gap-3">
                    {card.image_url && (
                      <img
                        src={`/images/${card.image_url}`}
                        alt={card.title}
                        className="w-12 h-16 object-contain rounded-lg bg-slate-50 border border-slate-100 flex-shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0 space-y-1">
                      <span
                        className="inline-block px-2 py-0.5 rounded-full text-[10px] font-black uppercase text-white"
                        style={{ backgroundColor: fam?.color || '#1D3A5F' }}
                      >
                        {fam?.name || card.family_id}
                      </span>

                      {isEditing ? (
                        <div className="space-y-1.5 pt-1">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-bold"
                          />
                          <input
                            type="text"
                            placeholder="Indice (optionnel)"
                            value={editHint}
                            onChange={(e) => setEditHint(e.target.value)}
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                          />
                          <div className="flex gap-1.5">
                            <button
                              onClick={() => handleSaveCard(card)}
                              disabled={savingCard}
                              className="px-3 py-1 bg-emerald-600 text-white rounded-lg text-xs font-bold flex items-center gap-1"
                            >
                              <Save size={12} /> Enregistrer
                            </button>
                            <button
                              onClick={() => setEditingCardId(null)}
                              className="px-3 py-1 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold"
                            >
                              Annuler
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="font-black text-sm text-sss-navy-dark">{card.title}</h4>
                            <button
                              onClick={() => startEditCard(card)}
                              className="text-[11px] font-bold text-sss-blue hover:underline flex-shrink-0"
                            >
                              Modifier
                            </button>
                          </div>
                          {card.hint && <p className="text-[11px] text-slate-500">{card.hint}</p>}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Synonymes */}
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {(card.synonyms || []).map((syn) => (
                        <span
                          key={syn}
                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 text-slate-700 rounded-full text-[11px] font-semibold"
                        >
                          {syn}
                          <button
                            onClick={() => handleRemoveSynonym(card, syn)}
                            className="text-slate-400 hover:text-sss-red"
                            title="Supprimer ce synonyme"
                          >
                            <Trash2 size={10} />
                          </button>
                        </span>
                      ))}
                    </div>

                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder="Ajouter un synonyme..."
                        value={editingCardId === card.id ? newSynonym : ''}
                        onFocus={() => {
                          if (editingCardId !== card.id) {
                            setEditingCardId(card.id);
                            setEditTitle(card.title);
                            setEditHint(card.hint || '');
                            setNewSynonym('');
                          }
                        }}
                        onChange={(e) => setNewSynonym(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddSynonym(card);
                          }
                        }}
                        className="flex-1 px-2.5 py-1.5 bg-sss-surface border border-slate-200 rounded-lg text-xs"
                      />
                      <button
                        onClick={() => handleAddSynonym(card)}
                        className="px-3 py-1.5 bg-sss-gold text-sss-navy-dark rounded-lg text-xs font-black flex items-center gap-1"
                      >
                        <Plus size={13} /> Ajouter
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ONGLET 4 : IMPORT JSON */}
      {activeTab === 'import' && (
        <div className="bg-white rounded-2xl p-6 shadow-md space-y-4">
          <h3 className="text-lg font-black text-sss-navy">Mise à jour des cartes</h3>
          <p className="text-sm text-slate-600">
            Importe ton fichier <code>.json</code> pour créer ou mettre à jour les familles et les
            signes.
          </p>
          <input
            type="file"
            accept=".json"
            onChange={handleFileUpload}
            className="block w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-sky-50 file:text-sss-blue file:font-bold"
          />
          {status && (
            <p className="p-3 bg-slate-100 rounded-xl text-sm font-medium text-sss-navy-dark">
              {status}
            </p>
          )}
        </div>
      )}

      {/* ONGLET 5 : JOURNAL D'AUDIT */}
      {activeTab === 'audit' && (
        <div className="bg-white rounded-2xl p-4 shadow-md space-y-2.5 max-h-[65vh] overflow-y-auto">
          {auditLogs.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-8">
              Aucune entrée dans le journal d’audit.
            </p>
          ) : (
            auditLogs.map((log) => (
              <div
                key={log.id}
                className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full bg-sss-navy text-white text-[10px] font-bold">
                      {log.action}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-600">
                      {log.actor_email || 'inconnu'} ({log.actor_role || '?'})
                    </span>
                  </div>
                  {log.details && <p className="text-slate-700">{log.details}</p>}
                </div>
                <span className="text-[10px] text-slate-400 whitespace-nowrap">
                  {new Date(log.created_at).toLocaleString('fr-FR')}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
import { useEffect, useState, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { Lock, BarChart3, Upload, Users, Layers, Target, AlertTriangle } from 'lucide-react';

interface ActionRow {
  id: string;
  room_id: string;
  family_id: string | null;
  card_id: string | null;
  action_type: 'ask_success' | 'ask_miss' | 'good_draw' | 'qcm_error';
  created_at: string;
}

interface RoomRow {
  id: string;
  mode: string;
  status: string;
}

interface FamilyRow {
  id: string;
  name: string;
  color: string;
}

interface CardRow {
  id: string;
  title: string;
  family_id: string;
}

export function Admin({ onBack }: { onBack: () => void }) {
  const [status, setStatus] = useState<string>('');
  const [pin, setPin] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [activeTab, setActiveTab] = useState<'kpi' | 'import'>('kpi');

  const [loadingStats, setLoadingStats] = useState(false);
  const [rooms, setRooms] = useState<RoomRow[]>([]);
  const [playersCount, setPlayersCount] = useState(0);
  const [actions, setActions] = useState<ActionRow[]>([]);
  const [families, setFamilies] = useState<FamilyRow[]>([]);
  const [cards, setCards] = useState<CardRow[]>([]);

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    const expectedCode = import.meta.env.VITE_ADMIN_CODE;
    if (pin === expectedCode) {
      setIsUnlocked(true);
    } else {
      alert('Code incorrect !');
      setPin('');
    }
  };

  useEffect(() => {
    if (!isUnlocked) return;

    const loadStats = async () => {
      setLoadingStats(true);
      const [rRes, pRes, aRes, fRes, cRes] = await Promise.all([
        supabase.from('rooms').select('id, mode, status'),
        supabase.from('players').select('id', { count: 'exact', head: true }),
        supabase.from('actions').select('id, room_id, family_id, card_id, action_type, created_at'),
        supabase.from('families').select('id, name, color'),
        supabase.from('cards').select('id, title, family_id'),
      ]);

      if (rRes.data) setRooms(rRes.data);
      if (typeof pRes.count === 'number') setPlayersCount(pRes.count);
      if (aRes.data) setActions(aRes.data);
      if (fRes.data) setFamilies(fRes.data);
      if (cRes.data) setCards(cRes.data);
      setLoadingStats(false);
    };

    loadStats();
  }, [isUnlocked]);

  const kpis = useMemo(() => {
    const totalActions = actions.length;
    const successes = actions.filter((a) => a.action_type === 'ask_success').length;
    const goodDraws = actions.filter((a) => a.action_type === 'good_draw').length;
    const qcmErrors = actions.filter((a) => a.action_type === 'qcm_error').length;
    const successRate = totalActions > 0 ? Math.round(((successes + goodDraws) / totalActions) * 100) : 0;

    // Répartition par mode de jeu
    const modeCounts: Record<string, number> = { easy: 0, qcm: 0, expert: 0 };
    for (const r of rooms) {
      const m = r.mode === 'choice' ? 'easy' : r.mode;
      modeCounts[m] = (modeCounts[m] || 0) + 1;
    }

    // Demandes & erreurs QCM par famille
    const familyStats = families
      .map((fam) => {
        const famActions = actions.filter((a) => a.family_id === fam.id);
        const famErrors = famActions.filter((a) => a.action_type === 'qcm_error').length;
        return {
          ...fam,
          total: famActions.length,
          errors: famErrors,
        };
      })
      .sort((a, b) => b.total - a.total);

    // Top 5 des cartes qui piègent le plus en QCM
    const cardErrorCounts: Record<string, number> = {};
    for (const a of actions) {
      if (a.action_type === 'qcm_error' && a.card_id) {
        cardErrorCounts[a.card_id] = (cardErrorCounts[a.card_id] || 0) + 1;
      }
    }
    const topTraps = Object.entries(cardErrorCounts)
      .map(([cardId, count]) => ({
        title: cards.find((c) => c.id === cardId)?.title || cardId,
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return {
      totalActions,
      successes,
      goodDraws,
      qcmErrors,
      successRate,
      modeCounts,
      familyStats,
      topTraps,
    };
  }, [actions, rooms, families, cards]);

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

      setStatus(`Succès : ${familiesToUpsert.length} familles et ${cardsToUpsert.length} cartes importées.`);
    } catch (err: any) {
      setStatus(`Erreur : ${err.message}`);
    }
  };

  if (!isUnlocked) {
    return (
      <form onSubmit={handleUnlock} className="max-w-md mx-auto p-6 bg-white rounded-2xl shadow-lg space-y-4">
        <div className="flex items-center justify-center gap-2 text-sss-navy">
          <Lock size={22} className="text-sss-gold" />
          <h2 className="text-xl font-black">Accès Administration</h2>
        </div>
        <input
          type="password"
          placeholder="Entre le code admin"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          className="w-full p-3 border rounded-xl text-center tracking-widest"
          autoFocus
        />
        <button type="submit" className="w-full py-2.5 bg-sss-navy text-white font-bold rounded-xl">
          Déverrouiller
        </button>
        <button type="button" onClick={onBack} className="w-full py-2 border rounded-xl text-gray-700">
          Retour à l'accueil
        </button>
      </form>
    );
  }

  return (
    <div className="max-w-3xl mx-auto p-5 bg-white rounded-3xl shadow-xl space-y-5 border-t-4 border-sss-gold">
      {/* Header & Onglets */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <h2 className="text-xl font-black text-sss-navy">Administration SSS</h2>
        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab('kpi')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition ${
              activeTab === 'kpi'
                ? 'bg-sss-navy text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <BarChart3 size={14} /> KPI & Stats
          </button>
          <button
            onClick={() => setActiveTab('import')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition ${
              activeTab === 'import'
                ? 'bg-sss-navy text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Upload size={14} /> Import JSON
          </button>
        </div>
      </div>

      {activeTab === 'kpi' && (
        <div className="space-y-5">
          {loadingStats ? (
            <p className="text-center text-sm text-slate-500 py-8">Chargement des statistiques...</p>
          ) : (
            <>
              {/* 4 KPI principaux */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                  <div className="flex items-center gap-1.5 text-slate-500 text-xs font-bold">
                    <Layers size={14} className="text-sss-navy" /> Salles
                  </div>
                  <p className="text-2xl font-black text-sss-navy mt-1">{rooms.length}</p>
                </div>

                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                  <div className="flex items-center gap-1.5 text-slate-500 text-xs font-bold">
                    <Users size={14} className="text-sky-600" /> Joueurs
                  </div>
                  <p className="text-2xl font-black text-sss-navy mt-1">{playersCount}</p>
                </div>

                <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-100">
                  <div className="flex items-center gap-1.5 text-emerald-700 text-xs font-bold">
                    <Target size={14} /> Réussite
                  </div>
                  <p className="text-2xl font-black text-emerald-700 mt-1">{kpis.successRate}%</p>
                </div>

                <div className="p-3 bg-amber-50 rounded-2xl border border-amber-200">
                  <div className="flex items-center gap-1.5 text-amber-800 text-xs font-bold">
                    <AlertTriangle size={14} /> Erreurs QCM
                  </div>
                  <p className="text-2xl font-black text-amber-800 mt-1">{kpis.qcmErrors}</p>
                </div>
              </div>

              {/* Répartition par mode */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 space-y-2">
                <h3 className="text-xs font-black uppercase text-sss-navy">Parties par mode</h3>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-white p-2 rounded-xl border">
                    <p className="text-lg font-black text-sss-navy">{kpis.modeCounts.easy}</p>
                    <p className="text-[11px] text-slate-500 font-semibold">Découverte</p>
                  </div>
                  <div className="bg-white p-2 rounded-xl border">
                    <p className="text-lg font-black text-sss-navy">{kpis.modeCounts.qcm}</p>
                    <p className="text-[11px] text-slate-500 font-semibold">QCM / Intrus</p>
                  </div>
                  <div className="bg-white p-2 rounded-xl border">
                    <p className="text-lg font-black text-sss-navy">{kpis.modeCounts.expert}</p>
                    <p className="text-[11px] text-slate-500 font-semibold">Expert</p>
                  </div>
                </div>
              </div>

              {/* Activité par famille */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase text-sss-navy">
                  Demandes & erreurs QCM par famille ({kpis.totalActions} actions)
                </h3>
                <div className="space-y-2">
                  {kpis.familyStats.map((fam) => {
                    const maxTotal = Math.max(...kpis.familyStats.map((f) => f.total), 1);
                    const widthPct = Math.round((fam.total / maxTotal) * 100);
                    return (
                      <div key={fam.id} className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-slate-700">{fam.name}</span>
                          <span className="text-slate-500">
                            {fam.total} dem.{' '}
                            {fam.errors > 0 && (
                              <span className="text-sss-red font-bold">({fam.errors} err. QCM)</span>
                            )}
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${widthPct}%`, backgroundColor: fam.color || '#1D3A5F' }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Top signes pièges */}
              {kpis.topTraps.length > 0 && (
                <div className="p-4 bg-red-50/70 rounded-2xl border border-red-100 space-y-2">
                  <h3 className="text-xs font-black uppercase text-sss-red">
                    Top des signes intrus les plus cliqués (mode QCM)
                  </h3>
                  <ul className="divide-y divide-red-100">
                    {kpis.topTraps.map((trap) => (
                      <li key={trap.title} className="py-1.5 flex justify-between text-xs font-semibold">
                        <span className="text-slate-800">{trap.title}</span>
                        <span className="text-sss-red font-black">{trap.count} fois</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {activeTab === 'import' && (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Importe ton fichier <code>.json</code> pour créer ou mettre à jour les familles et les signes.
          </p>
          <input
            type="file"
            accept=".json"
            onChange={handleFileUpload}
            className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-blue-50 file:text-blue-700"
          />
          {status && <p className="p-3 bg-gray-100 rounded-lg text-sm font-medium">{status}</p>}
        </div>
      )}

      <button onClick={onBack} className="w-full py-2.5 border border-slate-300 rounded-xl text-slate-700 font-bold text-sm hover:bg-slate-50">
        Retour à l'accueil
      </button>
    </div>
  );
}
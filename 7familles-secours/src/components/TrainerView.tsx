import { useState, useEffect, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import type { Card, Family, Player, Room } from '../types';
import {
  Lock,
  ArrowLeft,
  Users,
  RefreshCw,
  Eye,
  CheckCircle2,
  X,
  Clock,
  LogOut,
} from 'lucide-react';

interface TrainerViewProps {
  onBack: () => void;
}

export function TrainerView({ onBack }: TrainerViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [rooms, setRooms] = useState<Room[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [roomPlayers, setRoomPlayers] = useState<Player[]>([]);
  const [families, setFamilies] = useState<Family[]>([]);
  const [allCards, setAllCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(false);
  const [zoomedCard, setZoomedCard] = useState<Card | null>(null);

  // Restaure automatiquement la session formateur/admin si déjà connecté
  useEffect(() => {
    const checkSession = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return;
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', session.user.id)
        .maybeSingle();
      if (profile?.role === 'trainer' || profile?.role === 'admin') {
        setIsUnlocked(true);
      }
    };
    checkSession();
  }, []);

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

    if (profile?.role !== 'trainer' && profile?.role !== 'admin') {
      await supabase.auth.signOut();
      setAuthError("Ce compte n'a pas les droits formateur.");
      setAuthLoading(false);
      return;
    }

    setIsUnlocked(true);
    setAuthLoading(false);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setIsUnlocked(false);
    setEmail('');
    setPassword('');
    setSelectedRoomId(null);
    setRoomPlayers([]);
  };

  // Chargement initial du catalogue (familles & cartes)
  useEffect(() => {
    if (!isUnlocked) return;
    const loadCatalog = async () => {
      const [{ data: fams }, { data: crds }] = await Promise.all([
        supabase.from('families').select('*'),
        supabase.from('cards').select('*'),
      ]);
      if (fams) setFamilies(fams);
      if (crds) setAllCards(crds);
    };
    loadCatalog();
  }, [isUnlocked]);

  // Chargement des salles actives (avec polling toutes les 3s)
  const loadRooms = async () => {
    setLoading(true);
    const { data } = await supabase
      .from('rooms')
      .select('*')
      .in('status', ['waiting', 'playing'])
      .order('created_at', { ascending: false });
    if (data) setRooms(data as Room[]);
    setLoading(false);
  };

  useEffect(() => {
    if (!isUnlocked || selectedRoomId) return;
    loadRooms();
    const interval = setInterval(loadRooms, 3000);
    return () => clearInterval(interval);
  }, [isUnlocked, selectedRoomId]);

  // Suivi en direct d'une salle sélectionnée (polling toutes les 3s)
  const loadSelectedRoom = async (roomId: string) => {
    const [{ data: r }, { data: p }] = await Promise.all([
      supabase.from('rooms').select('*').eq('id', roomId).single(),
      supabase
        .from('players')
        .select('*')
        .eq('room_id', roomId)
        .order('seat_order', { ascending: true }),
    ]);

    if (r) {
      setRooms((prev) =>
        prev.some((x) => x.id === r.id)
          ? prev.map((x) => (x.id === r.id ? (r as Room) : x))
          : [r as Room, ...prev]
      );
    }
    if (p) setRoomPlayers(p as Player[]);
  };

  useEffect(() => {
    if (!isUnlocked || !selectedRoomId) return;
    loadSelectedRoom(selectedRoomId);
    const interval = setInterval(() => loadSelectedRoom(selectedRoomId), 3000);
    return () => clearInterval(interval);
  }, [isUnlocked, selectedRoomId]);

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) || null,
    [rooms, selectedRoomId]
  );

  // Écran de connexion
  if (!isUnlocked) {
    return (
      <form
        onSubmit={handleUnlock}
        className="max-w-md mx-auto p-6 bg-white rounded-3xl shadow-2xl border-t-4 border-sss-blue space-y-4"
      >
        <div className="flex items-center justify-center gap-2 text-sss-navy">
          <Lock size={22} className="text-sss-blue" />
          <h2 className="text-xl font-black">Espace Formateur</h2>
        </div>
        <p className="text-xs text-slate-500 text-center">
          Connecte-toi avec ton compte formateur ou administrateur.
        </p>

        <input
          type="email"
          placeholder="Email formateur"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="w-full p-3 bg-sss-surface border border-slate-300 rounded-xl text-sm text-sss-navy-dark focus:outline-none focus:ring-2 focus:ring-sss-blue"
        />
        <input
          type="password"
          placeholder="Mot de passe"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          className="w-full p-3 bg-sss-surface border border-slate-300 rounded-xl text-sm text-sss-navy-dark focus:outline-none focus:ring-2 focus:ring-sss-blue"
        />

        {authError && (
          <p className="text-xs font-bold text-sss-red bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-center">
            {authError}
          </p>
        )}

        <button
          type="submit"
          disabled={authLoading}
          className="w-full py-3 bg-sss-navy hover:bg-sss-navy-dark text-white font-black rounded-xl shadow transition uppercase text-xs tracking-wide disabled:opacity-50"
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

  // Vue 1 : Liste des salles actives
  if (!selectedRoom) {
    return (
      <div className="max-w-3xl mx-auto space-y-4 pb-8">
        <div className="bg-sss-navy text-white rounded-3xl p-4 shadow-xl border-b-4 border-sss-gold flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="p-2 bg-white/10 hover:bg-white/20 rounded-full transition"
              title="Retour à l'accueil"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <h2 className="text-lg font-black leading-tight flex items-center gap-2">
                <Eye size={18} className="text-sss-gold" /> Espace Formateur
              </h2>
              <p className="text-[11px] text-sky-200">
                {rooms.length} salle{rooms.length > 1 ? 's' : ''} active{rooms.length > 1 ? 's' : ''} • Mise à jour auto (3s)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={loadRooms}
              disabled={loading}
              className="p-2 bg-white/10 hover:bg-white/20 rounded-full transition"
              title="Rafraîchir"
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

        {rooms.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center text-sm text-slate-400 shadow">
            Aucune salle en attente ou en cours pour le moment.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {rooms.map((r) => (
              <button
                key={r.id}
                onClick={() => setSelectedRoomId(r.id)}
                className="bg-white rounded-2xl p-4 shadow-md border-l-4 border-sss-gold text-left hover:shadow-lg transition space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-2xl font-black text-sss-navy tracking-widest">
                    {r.code}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                      r.status === 'playing'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {r.status === 'playing' ? 'En cours' : 'En attente'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                  <span className="uppercase">Mode : {r.mode}</span>
                  <span>Pioche : {r.draw_pile?.length || 0} cartes</span>
                </div>
                {r.last_action?.text && (
                  <p className="text-[11px] text-slate-600 bg-slate-50 p-2 rounded-lg line-clamp-2">
                    {r.last_action.text}
                  </p>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Vue 2 : Détail en direct d'une salle (toutes les mains + indicateurs coup de pouce)
  return (
    <div className="max-w-5xl mx-auto space-y-4 pb-8">
      {/* Header salle */}
      <div className="bg-sss-navy text-white rounded-3xl p-4 shadow-xl border-b-4 border-sss-gold space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setSelectedRoomId(null);
                setRoomPlayers([]);
              }}
              className="p-2 bg-white/10 hover:bg-white/20 rounded-full transition"
              title="Retour aux salles"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <h2 className="text-lg font-black leading-tight flex items-center gap-2">
                Salle {selectedRoom.code}
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-sss-gold text-sss-navy-dark">
                  {selectedRoom.mode}
                </span>
              </h2>
              <p className="text-[11px] text-sky-200 flex items-center gap-2">
                <span>
                  <Users size={11} className="inline mr-1" />
                  {roomPlayers.length} joueurs
                </span>
                <span>• Pioche : {selectedRoom.draw_pile?.length || 0} cartes</span>
                {selectedRoom.status === 'finished' && (
                  <span className="text-amber-300 font-bold">• Partie terminée</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => loadSelectedRoom(selectedRoom.id)}
              className="p-2 bg-white/10 hover:bg-white/20 rounded-full transition"
              title="Rafraîchir"
            >
              <RefreshCw size={16} />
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

        {selectedRoom.last_action?.text && (
          <div className="bg-white/10 backdrop-blur px-3 py-2 rounded-xl text-xs font-semibold text-sky-100">
            <Clock size={12} className="inline mr-1.5 text-sss-gold" />
            {selectedRoom.last_action.text}
          </div>
        )}
      </div>

      {/* Grille des joueurs et de leurs mains */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {roomPlayers.map((player) => {
          const isTurn = selectedRoom.current_turn_player_id === player.id;
          const playerCards = allCards.filter((c) => player.hand.includes(c.id));

          // Regroupement par famille
          const grouped = families
            .map((fam) => {
              const famCards = playerCards
                .filter((c) => c.family_id === fam.id)
                .sort((a, b) => a.id.localeCompare(b.id));
              return { fam, cards: famCards };
            })
            .filter((g) => g.cards.length > 0);

          // Indicateur "proche du but" (5 ou 6 cartes sur 7)
          const closeFamilies = grouped.filter((g) => g.cards.length >= 5);

          return (
            <div
              key={player.id}
              className={`bg-white rounded-2xl p-4 shadow-md border-2 space-y-3 ${
                isTurn ? 'border-sss-gold ring-2 ring-sss-gold/30' : 'border-transparent'
              }`}
            >
              {/* En-tête du joueur */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-base font-black text-sss-navy truncate">
                    {player.name}
                  </h3>
                  {isTurn && (
                    <span className="px-2 py-0.5 bg-sss-gold text-sss-navy-dark text-[10px] font-black uppercase rounded-full flex-shrink-0 animate-pulse">
                      À son tour
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-xs font-bold flex-shrink-0">
                  <span className="text-slate-500">{player.hand.length} cartes</span>
                  <span className="flex items-center gap-0.5 text-emerald-600">
                    <CheckCircle2 size={13} /> {player.completed_families.length}
                  </span>
                </div>
              </div>

              {/* Badges "Coup de pouce" si proche de compléter une famille */}
              {closeFamilies.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {closeFamilies.map((g) => (
                    <span
                      key={g.fam.id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 border border-amber-300 text-amber-800 rounded-full text-[10px] font-black"
                    >
                      Proche : {g.fam.name} ({g.cards.length}/7)
                    </span>
                  ))}
                </div>
              )}

              {/* Cartes regroupées par famille */}
              {grouped.length === 0 ? (
                <p className="text-xs text-slate-400 italic">Main vide.</p>
              ) : (
                <div className="space-y-2.5">
                  {grouped.map(({ fam, cards }) => (
                    <div key={fam.id} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span className="flex items-center gap-1.5 text-sss-navy-dark">
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: fam.color || '#1D3A5F' }}
                          />
                          {fam.name}
                        </span>
                        <span className="text-slate-400">{cards.length}/7</span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {cards.map((card) => (
                          <button
                            key={card.id}
                            type="button"
                            onClick={() => setZoomedCard(card)}
                            title={card.title}
                            className="w-12 rounded-lg border border-slate-200 bg-slate-50 p-0.5 hover:border-sss-gold hover:scale-105 transition text-center"
                          >
                            {card.image_url ? (
                              <img
                                src={`/images/${card.image_url}`}
                                alt={card.title}
                                className="w-full h-14 object-contain rounded"
                              />
                            ) : (
                              <div className="h-14 flex items-center justify-center p-0.5">
                                <span className="text-[8px] font-bold text-slate-700 leading-tight line-clamp-3">
                                  {card.title}
                                </span>
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Modale de zoom sur une carte */}
      {zoomedCard && (
        <div
          onClick={() => setZoomedCard(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-6"
        >
          <div className="relative max-w-xs w-full rounded-3xl overflow-hidden shadow-2xl">
            <button
              onClick={() => setZoomedCard(null)}
              className="absolute top-3 right-3 bg-black/60 text-white p-1.5 rounded-full z-10"
            >
              <X size={20} />
            </button>
            {zoomedCard.image_url ? (
              <img
                src={`/images/${zoomedCard.image_url}`}
                alt={zoomedCard.title}
                className="w-full h-auto object-contain"
              />
            ) : (
              <div className="p-6 bg-white text-slate-900">
                <h3 className="text-lg font-black">{zoomedCard.title}</h3>
                {zoomedCard.hint && <p className="text-sm text-slate-600 mt-2">{zoomedCard.hint}</p>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
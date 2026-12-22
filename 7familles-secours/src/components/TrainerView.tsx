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
  SkipForward,
  UserX,
  Flag,
  Sparkles,
} from 'lucide-react';
import { logAudit } from '../lib/audit';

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
  const [roomFilter, setRoomFilter] = useState<'active' | 'finished'>('active');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [roomPlayers, setRoomPlayers] = useState<Player[]>([]);
  const [families, setFamilies] = useState<Family[]>([]);
  const [allCards, setAllCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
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
      if (['trainer', 'admin', 'dev'].includes(profile?.role)) {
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

    if (!['trainer', 'admin', 'dev'].includes(profile?.role)) {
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

  // Chargement des salles (actives ou terminées récemment, avec polling toutes les 3s)
  const loadRooms = async () => {
    setLoading(true);
    const query = supabase
      .from('rooms')
      .select('*')
      .order('created_at', { ascending: false });

    const { data } =
      roomFilter === 'active'
        ? await query.in('status', ['waiting', 'playing'])
        : await query.eq('status', 'finished').limit(20);

    if (data) setRooms(data as Room[]);
    setLoading(false);
  };

  useEffect(() => {
    if (!isUnlocked || selectedRoomId) return;
    loadRooms();
    const interval = setInterval(loadRooms, 3000);
    return () => clearInterval(interval);
  }, [isUnlocked, selectedRoomId, roomFilter]);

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

  // Trouve le joueur suivant dans l'ordre des sièges
  const getNextPlayer = (
    playersList: Player[],
    fromSeatOrder: number,
    canDraw: boolean
  ): Player | null => {
    if (playersList.length === 0) return null;
    const ordered = [...playersList].sort((a, b) => a.seat_order - b.seat_order);
    const total = ordered.length;
    for (let step = 1; step <= total; step++) {
      const candidateSeat = (fromSeatOrder + step) % total;
      const candidate = ordered.find((p) => p.seat_order === candidateSeat);
      if (candidate && (candidate.hand.length > 0 || canDraw)) {
        return candidate;
      }
    }
    return ordered[0];
  };

  // --- ACTIONS DE MODÉRATION ---

  const handleEndGame = async () => {
    if (!selectedRoom) return;
    if (!confirm(`Terminer immédiatement la partie ${selectedRoom.code} et afficher le podium ?`)) {
      return;
    }
    setActionBusy(true);
    await supabase
      .from('rooms')
      .update({
        status: 'finished',
        last_action: {
          text: 'Partie terminée par le formateur. Voici le classement final.',
          type: 'info',
        },
      })
      .eq('id', selectedRoom.id);
    await logAudit('end_game', `Salle ${selectedRoom.code} : partie terminée manuellement.`);
    await loadSelectedRoom(selectedRoom.id);
    setActionBusy(false);
  };

  const handleSkipTurn = async (player: Player) => {
    if (!selectedRoom || roomPlayers.length < 2) return;
    setActionBusy(true);
    const nextPlayer = getNextPlayer(
      roomPlayers,
      player.seat_order,
      (selectedRoom.draw_pile?.length || 0) > 0
    );
    await supabase
      .from('rooms')
      .update({
        current_turn_player_id: nextPlayer?.id || roomPlayers[0].id,
        turn_started_at: new Date().toISOString(),
        last_action: {
          text: `Le formateur a passé le tour de ${player.name}.`,
          type: 'miss',
        },
      })
      .eq('id', selectedRoom.id);
    await logAudit('skip_turn', `Salle ${selectedRoom.code} : a passé le tour de ${player.name}.`);
    await loadSelectedRoom(selectedRoom.id);
    setActionBusy(false);
  };

  const handleKickPlayer = async (player: Player) => {
    if (!selectedRoom) return;
    if (
      !confirm(
        `Exclure ${player.name} ? Ses ${player.hand.length} carte(s) seront remises et mélangées dans la pioche.`
      )
    ) {
      return;
    }
    setActionBusy(true);

    const returnedCards = [...player.hand];
    const newDrawPile = [...(selectedRoom.draw_pile || []), ...returnedCards].sort(
      () => Math.random() - 0.5
    );
    const remainingPlayers = roomPlayers.filter((p) => p.id !== player.id);

    const isTheirTurn = selectedRoom.current_turn_player_id === player.id;
    const nextPlayer =
      isTheirTurn && remainingPlayers.length > 0
        ? getNextPlayer(remainingPlayers, player.seat_order, newDrawPile.length > 0)
        : null;

    const roomUpdate: Record<string, unknown> = {
      draw_pile: newDrawPile,
      last_action: {
        text: `${player.name} a été exclu par le formateur. Ses ${returnedCards.length} carte(s) ont été remises dans la pioche.`,
        type: 'miss',
      },
    };

    if (nextPlayer) {
      roomUpdate.current_turn_player_id = nextPlayer.id;
      roomUpdate.turn_started_at = new Date().toISOString();
    }

    await supabase.from('rooms').update(roomUpdate).eq('id', selectedRoom.id);
    await supabase.from('players').delete().eq('id', player.id);
    await logAudit(
      'kick_player',
      `Salle ${selectedRoom.code} : a exclu ${player.name} (${returnedCards.length} carte(s) remise(s) en pioche).`
    );
    await loadSelectedRoom(selectedRoom.id);
    setActionBusy(false);
  };

  // Localise une carte manquante (chez un adversaire ou dans la pioche)
  const locateCard = (cardId: string, ownerId: string): string => {
    const holder = roomPlayers.find(
      (p) => p.id !== ownerId && p.hand.includes(cardId)
    );
    if (holder) return `chez ${holder.name}`;
    if (selectedRoom?.draw_pile?.includes(cardId)) return 'dans la pioche';
    return 'introuvable';
  };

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

  // Vue 1 : Liste des salles (Actives / Terminées récemment)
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
                {rooms.length} salle{rooms.length > 1 ? 's' : ''}{' '}
                {roomFilter === 'active' ? 'active' : 'terminée'}
                {rooms.length > 1 ? 's' : ''} • Mise à jour auto (3s)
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

        {/* Filtre Actives / Terminées récemment */}
        <div className="flex gap-2">
          <button
            onClick={() => setRoomFilter('active')}
            className={`px-4 py-2 rounded-full text-xs font-black transition ${
              roomFilter === 'active'
                ? 'bg-sss-navy text-white shadow'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            Salles actives
          </button>
          <button
            onClick={() => setRoomFilter('finished')}
            className={`px-4 py-2 rounded-full text-xs font-black transition ${
              roomFilter === 'finished'
                ? 'bg-sss-navy text-white shadow'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            Terminées récemment
          </button>
        </div>

        {rooms.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center text-sm text-slate-400 shadow">
            {roomFilter === 'active'
              ? 'Aucune salle en attente ou en cours pour le moment.'
              : 'Aucune salle terminée récemment.'}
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
                        : r.status === 'finished'
                        ? 'bg-slate-200 text-slate-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {r.status === 'playing'
                      ? 'En cours'
                      : r.status === 'finished'
                      ? 'Terminée'
                      : 'En attente'}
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

  // Vue 2 : Détail en direct d'une salle (modération + mains + localisation des cartes manquantes)
  return (
    <div className="max-w-5xl mx-auto space-y-4 pb-8">
      {/* Header salle */}
      <div className="bg-sss-navy text-white rounded-3xl p-4 shadow-xl border-b-4 border-sss-gold space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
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
                  {roomPlayers.length} joueur{roomPlayers.length > 1 ? 's' : ''}
                </span>
                <span>• Pioche : {selectedRoom.draw_pile?.length || 0} cartes</span>
                {selectedRoom.status === 'finished' && (
                  <span className="text-amber-300 font-bold">• Partie terminée</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {selectedRoom.status !== 'finished' && (
              <button
                onClick={handleEndGame}
                disabled={actionBusy}
                className="px-3 py-1.5 bg-sss-red hover:bg-red-700 disabled:opacity-50 text-white rounded-full text-[11px] font-black uppercase flex items-center gap-1.5 transition"
                title="Terminer la partie immédiatement"
              >
                <Flag size={12} /> Terminer
              </button>
            )}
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
          const isTurn =
            selectedRoom.status === 'playing' &&
            selectedRoom.current_turn_player_id === player.id;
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

          // Indicateur "proche du but" (5 ou 6 cartes sur 7) avec localisation des cartes manquantes
          const closeFamilies = grouped
            .filter((g) => g.cards.length >= 5)
            .map((g) => {
              const missing = allCards
                .filter((c) => c.family_id === g.fam.id && !player.hand.includes(c.id))
                .map((c) => ({
                  card: c,
                  location: locateCard(c.id, player.id),
                }));
              return { ...g, missing };
            });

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

              {/* Actions de modération par joueur */}
              {selectedRoom.status !== 'finished' && (
                <div className="flex flex-wrap gap-1.5">
                  {isTurn && (
                    <button
                      onClick={() => handleSkipTurn(player)}
                      disabled={actionBusy}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 rounded-lg text-[10px] font-black uppercase disabled:opacity-50 transition"
                    >
                      <SkipForward size={11} /> Passer le tour
                    </button>
                  )}
                  <button
                    onClick={() => handleKickPlayer(player)}
                    disabled={actionBusy}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-red-50 hover:bg-red-100 border border-red-200 text-sss-red rounded-lg text-[10px] font-black uppercase disabled:opacity-50 transition"
                  >
                    <UserX size={11} /> Exclure
                  </button>
                </div>
              )}

              {/* Badges "Coup de pouce" + localisation des cartes manquantes */}
              {closeFamilies.length > 0 && (
                <div className="space-y-1.5">
                  {closeFamilies.map((g) => (
                    <div
                      key={g.fam.id}
                      className="p-2 bg-amber-50 border border-amber-300 text-amber-900 rounded-xl text-[10px] space-y-1"
                    >
                      <div className="flex items-center gap-1 font-black">
                        <Sparkles size={10} /> Proche : {g.fam.name} ({g.cards.length}/7)
                      </div>
                      <ul className="space-y-0.5 pl-3.5 list-disc font-semibold text-amber-800">
                        {g.missing.map(({ card, location }) => (
                          <li key={card.id}>
                            <span className="font-bold">« {card.title} »</span> → {location}
                          </li>
                        ))}
                      </ul>
                    </div>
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
                {zoomedCard.hint && (
                  <p className="text-sm text-slate-600 mt-2">{zoomedCard.hint}</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
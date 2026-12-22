import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import type { Card, Family, Player, Room } from './types';
import type { UserRole } from './lib/audit';
import { generateRoomCode } from './lib/gameLogic';
import { Lobby } from './components/Lobby';
import { GameBoard } from './components/GameBoard';
import { Admin } from './components/Admin';
import { TrainerView } from './components/TrainerView';
import { StaffLogin } from './components/StaffLogin';
import { InviteAccept } from './components/InviteAccept';
import { Podium } from './components/Podium';

function extractInviteTokenFromHash(): string | null {
  const hash = window.location.hash || '';
  const match = hash.match(/invite=([^&]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export default function App() {
  const [view, setView] = useState<'home' | 'staff' | 'admin' | 'trainer'>('home');
  const [staffRole, setStaffRole] = useState<UserRole | null>(null);

  const [inviteToken, setInviteToken] = useState<string | null>(() => extractInviteTokenFromHash());

  const [playerName, setPlayerName] = useState('');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [isInviteFlow, setIsInviteFlow] = useState(false);

  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [currentPlayer, setCurrentPlayer] = useState<Player | null>(null);
  const [families, setFamilies] = useState<Family[]>([]);
  const [allCards, setAllCards] = useState<Card[]>([]);

  // 0. Écoute les changements de hash (#invite=...)
  useEffect(() => {
    const onHashChange = () => {
      setInviteToken(extractInviteTokenFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // 1. Charge les cartes, détecte ?room=XXXX et restaure la session si on recharge (F5)
  useEffect(() => {
    if (inviteToken) return;

    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code) {
      setRoomCodeInput(code.toUpperCase());
      setIsInviteFlow(true);
    }

    const loadCatalog = async () => {
      const { data: fams } = await supabase.from('families').select('*');
      const { data: crds } = await supabase.from('cards').select('*');
      if (fams) setFamilies(fams);
      if (crds) setAllCards(crds);
    };

    const restoreSession = async () => {
      const savedRoomId = localStorage.getItem('7fam_room_id');
      const savedPlayerId = localStorage.getItem('7fam_player_id');
      if (!savedRoomId || !savedPlayerId) return;

      const { data: r } = await supabase
        .from('rooms')
        .select('*')
        .eq('id', savedRoomId)
        .single();

      const { data: p } = await supabase
        .from('players')
        .select('*')
        .eq('room_id', savedRoomId)
        .order('seat_order', { ascending: true });

      const me = p?.find((x) => x.id === savedPlayerId);

      if (r && p && me) {
        setRoom(r);
        setPlayers(p);
        setCurrentPlayer(me);
      } else {
        localStorage.removeItem('7fam_room_id');
        localStorage.removeItem('7fam_player_id');
      }
    };

    loadCatalog();
    restoreSession();
  }, [inviteToken]);

  // 2. Abonnement Realtime + polling de secours toutes les 2 secondes
  useEffect(() => {
    if (!room || inviteToken) return;

    const refreshData = async () => {
      const { data: r } = await supabase.from('rooms').select('*').eq('id', room.id).single();
      const { data: p } = await supabase
        .from('players')
        .select('*')
        .eq('room_id', room.id)
        .order('seat_order', { ascending: true });

      if (r) setRoom(r);
      if (p) {
        setPlayers(p);
        const me = p.find((x) => x.id === currentPlayer?.id);
        if (me) setCurrentPlayer(me);
      }
    };

    refreshData();

    const channel = supabase
      .channel(`room:${room.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${room.id}` },
        refreshData
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'players', filter: `room_id=eq.${room.id}` },
        refreshData
      )
      .subscribe();

    const interval = setInterval(refreshData, 2000);

    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [room?.id, currentPlayer?.id, inviteToken]);

  const handleStaffSuccess = (role: UserRole) => {
    setStaffRole(role);
    if (role === 'admin' || role === 'dev') {
      setView('admin');
    } else {
      setView('trainer');
    }
  };

  const handleStaffLogout = async () => {
    await supabase.auth.signOut();
    setStaffRole(null);
    setView('home');
  };

  const handleInviteSuccess = async () => {
    setInviteToken(null);
    const { data: sessionData } = await supabase.auth.getSession();
    const user = sessionData.session?.user;

    if (user) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();

      const resolvedRole = (profile?.role as UserRole | undefined) ?? 'trainer';
      handleStaffSuccess(resolvedRole);
      return;
    }

    setView('staff');
  };

  const handleInviteCancel = () => {
    window.history.replaceState({}, '', window.location.pathname + window.location.search);
    setInviteToken(null);
    setView('home');
  };

  const createRoom = async () => {
    if (!playerName.trim()) return alert('Entre ton prénom !');
    const code = generateRoomCode();
    const { data: newRoom } = await supabase.from('rooms').insert({ code }).select().single();
    if (!newRoom) return;

    const { data: newPlayer } = await supabase
      .from('players')
      .insert({ room_id: newRoom.id, name: playerName.trim(), seat_order: 0, is_host: true })
      .select()
      .single();

    if (!newPlayer) return;

    localStorage.setItem('7fam_room_id', newRoom.id);
    localStorage.setItem('7fam_player_id', newPlayer.id);
    setRoom(newRoom);
    setCurrentPlayer(newPlayer);
    setPlayers([newPlayer]);
  };

  const joinRoom = async () => {
    if (!playerName.trim() || !roomCodeInput.trim()) return alert('Prénom et code requis !');
    const { data: existingRoom } = await supabase
      .from('rooms')
      .select('*')
      .eq('code', roomCodeInput.trim().toUpperCase())
      .single();

    if (!existingRoom) return alert('Salle introuvable !');
    if (existingRoom.status !== 'waiting') {
      return alert("Cette partie a déjà commencé, il n'est plus possible de la rejoindre.");
    }
    const { data: existingPlayers } = await supabase
      .from('players')
      .select('*')
      .eq('room_id', existingRoom.id);
    if ((existingPlayers?.length || 0) >= 6) return alert('La salle est complète (6 joueurs max).');

    const { data: newPlayer } = await supabase
      .from('players')
      .insert({
        room_id: existingRoom.id,
        name: playerName.trim(),
        seat_order: existingPlayers?.length || 0,
        is_host: false,
      })
      .select()
      .single();

    if (!newPlayer) return;

    localStorage.setItem('7fam_room_id', existingRoom.id);
    localStorage.setItem('7fam_player_id', newPlayer.id);
    setRoom(existingRoom);
    setCurrentPlayer(newPlayer);
    setPlayers([...(existingPlayers || []), newPlayer]);
  };

  const leaveRoom = () => {
    localStorage.removeItem('7fam_room_id');
    localStorage.removeItem('7fam_player_id');
    setRoom(null);
    setCurrentPlayer(null);
    setPlayers([]);
    window.history.replaceState({}, '', window.location.pathname);
  };

  // Parcours prioritaire : activation d'invitation staff (#invite=...)
  if (inviteToken) {
    return (
      <div className="min-h-screen bg-slate-100 py-10 px-4">
        <InviteAccept
          token={inviteToken}
          onSuccess={handleInviteSuccess}
          onCancel={handleInviteCancel}
        />
      </div>
    );
  }

  // Écran de connexion unique Staff
  if (view === 'staff') {
    return (
      <div className="min-h-screen bg-slate-100 py-10 px-4">
        <StaffLogin onSuccess={handleStaffSuccess} onBack={() => setView('home')} />
      </div>
    );
  }

  // Vue Admin (rôles admin et dev)
  if (view === 'admin' && staffRole && (staffRole === 'admin' || staffRole === 'dev')) {
    return (
      <div className="min-h-screen bg-slate-100 py-10 px-4">
        <Admin
          role={staffRole}
          onBack={() => setView('home')}
          onLogout={handleStaffLogout}
          onSwitchToTrainer={() => setView('trainer')}
        />
      </div>
    );
  }

  // Vue Formateur (rôles trainer, admin et dev)
  if (view === 'trainer' && staffRole) {
    return (
      <div className="min-h-screen bg-slate-100 py-10 px-4">
        <TrainerView
          role={staffRole}
          onBack={() => setView('home')}
          onLogout={handleStaffLogout}
          onSwitchToAdmin={
            staffRole === 'admin' || staffRole === 'dev' ? () => setView('admin') : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4">
      {!room || !currentPlayer ? (
        <div className="max-w-md mx-auto p-6 bg-white rounded-3xl shadow-2xl border-t-4 border-sss-gold space-y-5">
          {/* En-tête avec le logo rond transparent */}
          <div className="text-center space-y-2">
            <img
              src="/logo-sss.png"
              alt="Sauveteurs Secouristes de la Seine"
              className="w-24 h-24 mx-auto drop-shadow-md"
            />
            <h1 className="text-2xl font-black text-sss-navy tracking-tight">
              À chacun son symptôme !
            </h1>
            <p className="text-[11px] font-bold uppercase tracking-widest text-sss-blue">
              Secourir • Sauver • Soutenir
            </p>
          </div>

          {isInviteFlow ? (
            <div className="space-y-4">
              <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl text-center">
                <p className="text-[11px] font-bold uppercase tracking-wide text-sss-blue">
                  Tu as été invité à rejoindre la salle
                </p>
                <p className="text-3xl font-black text-sss-navy tracking-widest mt-1">
                  {roomCodeInput}
                </p>
              </div>

              <input
                type="text"
                placeholder="Ton prénom"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                className="w-full p-3 bg-sss-surface border border-slate-300 rounded-xl text-sss-navy-dark placeholder:text-slate-500 font-medium focus:outline-none focus:ring-2 focus:ring-sss-gold"
                autoFocus
              />

              <button
                onClick={joinRoom}
                className="w-full py-3.5 bg-sss-gold hover:bg-sss-gold-hover text-sss-navy-dark font-black rounded-xl shadow-md transition uppercase tracking-wide text-sm"
              >
                Rejoindre la partie
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsInviteFlow(false);
                  setRoomCodeInput('');
                  window.history.replaceState({}, '', window.location.pathname);
                }}
                className="w-full text-xs text-slate-400 hover:text-sss-navy underline transition pt-1"
              >
                Ce n'est pas ma salle — créer ou rejoindre une autre partie
              </button>
            </div>
          ) : (
            <>
              <input
                type="text"
                placeholder="Ton prénom"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                className="w-full p-3 bg-sss-surface border border-slate-300 rounded-xl text-sss-navy-dark placeholder:text-slate-500 font-medium focus:outline-none focus:ring-2 focus:ring-sss-gold"
              />

              <button
                onClick={createRoom}
                className="w-full py-3 bg-sss-gold hover:bg-sss-gold-hover text-sss-navy-dark font-black rounded-xl shadow-md transition uppercase tracking-wide text-sm"
              >
                Créer une nouvelle partie
              </button>

              <div className="border-t border-slate-200 pt-4 space-y-3">
                <input
                  type="text"
                  placeholder="Code salle (ex: A7K9)"
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                  className="w-full p-3 bg-sss-surface border border-slate-300 rounded-xl uppercase text-sss-navy-dark placeholder:text-slate-500 font-bold tracking-widest text-center focus:outline-none focus:ring-2 focus:ring-sss-blue"
                />
                <button
                  onClick={joinRoom}
                  className="w-full py-3 bg-sss-navy hover:bg-sss-navy-dark text-white font-bold rounded-xl shadow-md transition uppercase tracking-wide text-sm"
                >
                  Rejoindre la partie
                </button>
              </div>

              <button
                onClick={() => setView('staff')}
                className="w-full text-xs text-slate-500 hover:text-sss-navy underline transition"
              >
                Espace staff / Connexion
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {room.status === 'waiting' ? (
            <Lobby room={room} players={players} currentPlayer={currentPlayer} allCards={allCards} />
          ) : room.status === 'finished' ? (
            <Podium
              players={players}
              currentPlayerId={currentPlayer.id}
              families={families}
              onLeave={leaveRoom}
            />
          ) : (
            <GameBoard
              room={room}
              players={players}
              currentPlayer={currentPlayer}
              families={families}
              allCards={allCards}
              onLeave={leaveRoom}
            />
          )}
          <div className="text-center">
            <button onClick={leaveRoom} className="text-xs text-gray-400 hover:text-red-500 underline">
              Quitter la salle
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
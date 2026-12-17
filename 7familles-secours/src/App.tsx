import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import type { Card, Family, Player, Room } from './types';
import { generateRoomCode } from './lib/gameLogic';
import { Lobby } from './components/Lobby';
import { GameBoard } from './components/GameBoard';
import { Admin } from './components/Admin';

export default function App() {
  const [view, setView] = useState<'home' | 'admin'>('home');
  const [playerName, setPlayerName] = useState('');
  const [roomCodeInput, setRoomCodeInput] = useState('');

  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [currentPlayer, setCurrentPlayer] = useState<Player | null>(null);
  const [families, setFamilies] = useState<Family[]>([]);
  const [allCards, setAllCards] = useState<Card[]>([]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code) setRoomCodeInput(code.toUpperCase());

    const loadCatalog = async () => {
      const { data: fams } = await supabase.from('families').select('*');
      const { data: crds } = await supabase.from('cards').select('*');
      if (fams) setFamilies(fams);
      if (crds) setAllCards(crds);
    };
    loadCatalog();
  }, []);

  useEffect(() => {
    if (!room) return;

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

    const channel = supabase
      .channel(`room:${room.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${room.id}` }, refreshData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: `room_id=eq.${room.id}` }, refreshData)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [room?.id, currentPlayer?.id]);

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
    const { data: existingPlayers } = await supabase.from('players').select('*').eq('room_id', existingRoom.id);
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

    setRoom(existingRoom);
    setCurrentPlayer(newPlayer);
    setPlayers([...(existingPlayers || []), newPlayer]);
  };

  if (view === 'admin') {
    return (
      <div className="min-h-screen bg-slate-100 py-10 px-4">
        <Admin onBack={() => setView('home')} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4">
      {!room || !currentPlayer ? (
        <div className="max-w-md mx-auto p-6 bg-white rounded-2xl shadow-lg space-y-5">
          <h1 className="text-2xl font-black text-center text-blue-700">7 Familles Secours</h1>
          <input
            type="text"
            placeholder="Ton prénom"
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            className="w-full p-3 border rounded-xl"
          />
          <button onClick={createRoom} className="w-full py-3 bg-blue-600 text-white font-bold rounded-xl">
            Créer une nouvelle partie
          </button>
          <div className="border-t pt-4 space-y-3">
            <input
              type="text"
              placeholder="Code salle (ex: A7K9)"
              value={roomCodeInput}
              onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
              className="w-full p-3 border rounded-xl uppercase"
            />
            <button onClick={joinRoom} className="w-full py-3 bg-gray-800 text-white font-bold rounded-xl">
              Rejoindre la partie
            </button>
          </div>
          <button onClick={() => setView('admin')} className="w-full text-xs text-gray-400 underline">
            Accès Administration (Import JSON)
          </button>
        </div>
      ) : room.status === 'waiting' ? (
        <Lobby room={room} players={players} currentPlayer={currentPlayer} allCards={allCards} />
      ) : (
        <GameBoard
          room={room}
          players={players}
          currentPlayer={currentPlayer}
          families={families}
          allCards={allCards}
        />
      )}
    </div>
  );
}
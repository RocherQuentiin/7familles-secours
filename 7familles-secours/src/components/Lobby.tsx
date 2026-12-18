import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { supabase } from '../lib/supabase';
import type { Card, Player, Room } from '../types';
import { shuffle } from '../lib/gameLogic';
import { Copy, Play, Users } from 'lucide-react';

interface LobbyProps {
  room: Room;
  players: Player[];
  currentPlayer: Player;
  allCards: Card[];
}

export function Lobby({ room, players, currentPlayer, allCards }: LobbyProps) {
  const [mode, setMode] = useState<'choice' | 'qcm' | 'expert'>(room.mode);
  const joinUrl = `${window.location.origin}/?room=${room.code}`;

  const copyLink = () => {
    navigator.clipboard.writeText(joinUrl);
    alert('Lien copié !');
  };

  const startGame = async () => {
  if (players.length < 2 && !import.meta.env.DEV) return alert('Il faut au moins 2 joueurs.');    const deck = shuffle(allCards.map((c) => c.id));
    const cardsPerPlayer = players.length <= 4 ? 7 : 6;

    for (let i = 0; i < players.length; i++) {
      const hand = deck.splice(0, cardsPerPlayer);
      await supabase.from('players').update({ hand }).eq('id', players[i].id);
    }

    await supabase
      .from('rooms')
      .update({
        status: 'playing',
        mode,
        draw_pile: deck,
        current_turn_player_id: players[0].id,
        last_action: { text: 'La partie commence ! Bonne chance.', type: 'info' },
      })
      .eq('id', room.id);
  };
  const addBotPlayer = async () => {
    if (players.length >= 6) return;
    const botNames = ['Alice (Bot)', 'Lucas (Bot)', 'Emma (Bot)', 'Léo (Bot)', 'Chloé (Bot)'];
    const botName = botNames[(players.length - 1) % botNames.length];

    await supabase.from('players').insert({
      room_id: room.id,
      name: botName,
      seat_order: players.length,
      is_host: false,
    });
  };

  return (
    <div className="max-w-md mx-auto p-6 bg-white rounded-2xl shadow-lg space-y-6 text-center">
      <div>
        <p className="text-sm text-gray-500 uppercase tracking-wider">Code de la salle</p>
        <h2 className="text-4xl font-black text-blue-600 tracking-widest">{room.code}</h2>
      </div>

      <div className="flex justify-center p-4 bg-gray-50 rounded-xl">
        <QRCodeSVG value={joinUrl} size={180} />
      </div>

      <button
        onClick={copyLink}
        className="w-full py-2 px-4 border border-blue-200 text-blue-600 rounded-lg flex items-center justify-center gap-2 hover:bg-blue-50"
      >
        <Copy size={18} /> Copier le lien d'invitation
      </button>

      <div className="text-left space-y-2">
        <h3 className="font-semibold flex items-center gap-2 text-gray-700">
          <Users size={18} /> Joueurs ({players.length}/6)
        </h3>
        <ul className="space-y-1">
          {players.map((p) => (
            <li key={p.id} className="px-3 py-2 bg-gray-100 rounded-lg flex justify-between">
              <span>{p.name}</span>
              {p.is_host && <span className="text-xs bg-blue-600 text-white px-2 py-0.5 rounded">Hôte</span>}
            </li>
          ))}
        </ul>
      </div>

      {currentPlayer.is_host ? (
        <div className="space-y-4 pt-2 border-t">
          <div className="text-left">
            <label className="text-sm font-medium text-gray-700">Mode de demande :</label>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as 'choice' | 'qcm' | 'expert')}
              className="w-full mt-1 p-2 border rounded-lg"
            >
              <option value="choice">Découverte (Boutons)</option>
              <option value="qcm">QCM (Trouver le bon signe)</option>
              <option value="expert">Expert (Saisie libre)</option>
            </select>
          </div>
          {import.meta.env.DEV && players.length < 6 && (
            <button
              onClick={addBotPlayer}
              className="w-full py-2 border-2 border-dashed border-emerald-400 text-emerald-700 font-bold rounded-xl text-sm hover:bg-emerald-50"
            >
              + Ajouter un joueur fictif (Local)
            </button>
          )}
          <button
            onClick={startGame}
            disabled={players.length < 2 && !import.meta.env.DEV}
            className="w-full py-3 bg-blue-600 text-white font-bold rounded-xl flex items-center justify-center gap-2 disabled:opacity-50"
          >
          
            <Play size={20} /> Lancer la partie
          </button>
        </div>
      ) : (
        <p className="text-sm text-gray-500 animate-pulse">En attente de l'hôte pour lancer la partie...</p>
      )}
    </div>
  );
}
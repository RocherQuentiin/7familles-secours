import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { supabase } from '../lib/supabase';
import type { Card, Player, Room } from '../types';
import { Users, Copy, Check, Play, Clock } from 'lucide-react';

interface LobbyProps {
  room: Room;
  players: Player[];
  currentPlayer: Player;
  allCards: Card[];
}

export function Lobby({ room, players, currentPlayer, allCards }: LobbyProps) {
  const [mode, setMode] = useState<'choice' | 'qcm' | 'expert'>('qcm');
  const [durationMinutes, setDurationMinutes] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const inviteUrl = `${window.location.origin}/?room=${room.code}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert(`Lien d'invitation : ${inviteUrl}`);
    }
  };

  const startGame = async () => {
    if (players.length < 2) {
      return alert('Il faut au moins 2 joueurs pour lancer la partie !');
    }

    // Mélange des cartes
    const shuffled = [...allCards].map((c) => c.id).sort(() => Math.random() - 0.5);

    // Distribution de 7 cartes par joueur
    const updates = players.map((player) => {
      const hand = shuffled.splice(0, 7);
      return supabase
        .from('players')
        .update({ hand, completed_families: [] })
        .eq('id', player.id);
    });
    await Promise.all(updates);

    const endsAt = durationMinutes
      ? new Date(Date.now() + durationMinutes * 60 * 1000).toISOString()
      : null;

    await supabase
      .from('rooms')
      .update({
        status: 'playing',
        mode,
        draw_pile: shuffled,
        current_turn_player_id: players[0].id,
        turn_started_at: new Date().toISOString(),
        duration_minutes: durationMinutes,
        ends_at: endsAt,
        last_action: {
          text: durationMinutes
            ? `La partie commence ! Durée : ${durationMinutes} min. Bonne chance !`
            : 'La partie commence ! Bonne chance.',
          type: 'info',
        },
      })
      .eq('id', room.id);
  };

  return (
    <div className="max-w-md mx-auto p-6 bg-white rounded-3xl shadow-2xl border-t-4 border-sss-gold space-y-5">
      <div className="text-center space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-widest text-sss-blue">
          Code de la salle
        </p>
        <p className="text-4xl font-black text-sss-navy tracking-widest">{room.code}</p>

        {/* QR Code pour rejoindre directement */}
        <div className="flex justify-center pt-1">
          <div className="p-3 bg-white border-2 border-slate-200 rounded-2xl shadow-sm inline-block">
            <QRCodeSVG value={inviteUrl} size={140} />
          </div>
        </div>

        <button
          onClick={copyLink}
          className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 bg-sss-surface hover:bg-slate-200 text-sss-navy-dark text-xs font-bold rounded-full transition"
        >
          {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
          {copied ? 'Lien copié !' : "Copier le lien d'invitation"}
        </button>
      </div>

      {/* Liste des joueurs */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-bold text-slate-600 uppercase">
          <span className="flex items-center gap-1">
            <Users size={14} /> Joueurs ({players.length}/6)
          </span>
        </div>
        <div className="space-y-1.5">
          {players.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between p-2.5 bg-sss-surface rounded-xl text-sm font-bold text-sss-navy-dark"
            >
              <span>
                {p.name} {p.id === currentPlayer.id && '(toi)'}
              </span>
              {p.is_host && (
                <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-sss-gold/30 text-sss-navy-dark rounded-full">
                  Hôte
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Paramètres réservés à l'hôte */}
      {currentPlayer.is_host ? (
        <div className="space-y-4 border-t border-slate-200 pt-4">
          <div className="text-left">
            <label className="text-xs font-bold uppercase text-slate-600">
              Mode de jeu :
            </label>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as 'choice' | 'qcm' | 'expert')}
              className="w-full mt-1 p-2.5 bg-sss-surface border border-slate-300 rounded-xl text-sm font-medium text-sss-navy-dark"
            >
              <option value="choice">Découverte (menu déroulant)</option>
              <option value="qcm">QCM / Intrus (6 propositions)</option>
              <option value="expert">Expert (saisie libre)</option>
            </select>
          </div>

          <div className="text-left">
            <label className="text-xs font-bold uppercase text-slate-600 flex items-center gap-1">
              <Clock size={13} /> Durée de la partie :
            </label>
            <select
              value={durationMinutes ?? ''}
              onChange={(e) =>
                setDurationMinutes(e.target.value ? Number(e.target.value) : null)
              }
              className="w-full mt-1 p-2.5 bg-sss-surface border border-slate-300 rounded-xl text-sm font-medium text-sss-navy-dark"
            >
              <option value="">Illimitée (jusqu'aux 7 familles)</option>
              <option value="10">10 minutes</option>
              <option value="15">15 minutes</option>
              <option value="20">20 minutes</option>
              <option value="30">30 minutes</option>
              <option value="45">45 minutes</option>
              <option value="60">1 heure</option>
            </select>
          </div>

          <button
            onClick={startGame}
            disabled={players.length < 2}
            className="w-full py-3.5 bg-sss-gold hover:bg-sss-gold-hover text-sss-navy-dark font-black rounded-xl shadow-md flex items-center justify-center gap-2 uppercase tracking-wide text-sm disabled:opacity-40 transition"
          >
            <Play size={16} /> Lancer la partie
          </button>
        </div>
      ) : (
        <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl text-center text-xs font-semibold text-sss-navy">
          En attente que l'hôte lance la partie...
        </div>
      )}
    </div>
  );
}
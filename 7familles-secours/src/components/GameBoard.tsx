import { useState, useMemo } from 'react';
import Fuse from 'fuse.js';
import { supabase } from '../lib/supabase';
import type { Card, Family, Player, Room } from '../types';
import { checkCompletedFamilies } from '../lib/gameLogic';

interface GameBoardProps {
  room: Room;
  players: Player[];
  currentPlayer: Player;
  families: Family[];
  allCards: Card[];
}

export function GameBoard({ room, players, currentPlayer, families, allCards }: GameBoardProps) {
  const [targetPlayerId, setTargetPlayerId] = useState<string>('');
  const [selectedFamilyId, setSelectedFamilyId] = useState<string>('');
  const [selectedCardId, setSelectedCardId] = useState<string>('');
  const [searchText, setSearchText] = useState<string>('');

  const isMyTurn = room.current_turn_player_id === currentPlayer.id;
  const opponents = players.filter((p) => p.id !== currentPlayer.id);
  const myCards = allCards.filter((c) => currentPlayer.hand.includes(c.id));

  const missingCardsInFamily = useMemo(() => {
    return allCards.filter(
      (c) => c.family_id === selectedFamilyId && !currentPlayer.hand.includes(c.id)
    );
  }, [selectedFamilyId, allCards, currentPlayer.hand]);

  const handleAsk = async () => {
    if (!targetPlayerId || !selectedFamilyId) return;
    const targetPlayer = players.find((p) => p.id === targetPlayerId);
    if (!targetPlayer) return;

    let askedCard: Card | undefined;

    if (room.mode === 'expert') {
      const fuse = new Fuse(missingCardsInFamily, {
        keys: ['title', 'synonyms'],
        threshold: 0.4,
      });
      const result = fuse.search(searchText);
      askedCard = result[0]?.item;
    } else {
      askedCard = allCards.find((c) => c.id === selectedCardId);
    }

    if (!askedCard) {
      return alert("Aucun signe correspondant trouvé. Vérifie l'orthographe !");
    }

    const hasCard = targetPlayer.hand.includes(askedCard.id);

    if (hasCard) {
      const newTargetHand = targetPlayer.hand.filter((id) => id !== askedCard!.id);
      const rawMyHand = [...currentPlayer.hand, askedCard.id];
      const { completedFamilyIds, newHand } = checkCompletedFamilies(rawMyHand, allCards);

      await supabase.from('players').update({ hand: newTargetHand }).eq('id', targetPlayer.id);
      await supabase
        .from('players')
        .update({
          hand: newHand,
          completed_families: [...currentPlayer.completed_families, ...completedFamilyIds],
        })
        .eq('id', currentPlayer.id);

      await supabase
        .from('rooms')
        .update({
          last_action: {
            text: `${currentPlayer.name} a pris "${askedCard.title}" à ${targetPlayer.name} !`,
            type: 'success',
          },
        })
        .eq('id', room.id);
    } else {
      const newDrawPile = [...room.draw_pile];
      const drawnCardId = newDrawPile.shift();
      let newMyHand = [...currentPlayer.hand];
      if (drawnCardId) newMyHand.push(drawnCardId);

      const { completedFamilyIds, newHand } = checkCompletedFamilies(newMyHand, allCards);

      await supabase
        .from('players')
        .update({
          hand: newHand,
          completed_families: [...currentPlayer.completed_families, ...completedFamilyIds],
        })
        .eq('id', currentPlayer.id);

      const nextSeat = (currentPlayer.seat_order + 1) % players.length;
      const nextPlayer = players.find((p) => p.seat_order === nextSeat);

      await supabase
        .from('rooms')
        .update({
          draw_pile: newDrawPile,
          current_turn_player_id: nextPlayer?.id || players[0].id,
          last_action: {
            text: `${currentPlayer.name} a demandé "${askedCard.title}" à ${targetPlayer.name}... Pioche !`,
            type: 'miss',
          },
        })
        .eq('id', room.id);
    }

    setSearchText('');
    setSelectedCardId('');
  };

  return (
    <div className="max-w-lg mx-auto p-4 space-y-4">
      <div className="flex justify-between items-center bg-white p-3 rounded-xl shadow">
        <span className={`font-bold ${isMyTurn ? 'text-green-600' : 'text-gray-500'}`}>
          {isMyTurn ? "C'est à ton tour !" : 'Tour en cours...'}
        </span>
        <span className="text-sm bg-gray-100 px-3 py-1 rounded-full">
          Pioche : {room.draw_pile.length}
        </span>
      </div>

      {room.last_action && (
        <div
          className={`p-3 rounded-xl text-sm font-medium ${
            room.last_action.type === 'success'
              ? 'bg-green-100 text-green-800'
              : room.last_action.type === 'miss'
              ? 'bg-orange-100 text-orange-800'
              : 'bg-blue-100 text-blue-800'
          }`}
        >
          {room.last_action.text}
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1">
        {opponents.map((opp) => (
          <div key={opp.id} className="min-w-[110px] p-2 bg-white rounded-xl shadow text-center">
            <p className="font-bold text-sm truncate">{opp.name}</p>
            <p className="text-xs text-gray-500">{opp.hand.length} cartes</p>
            <p className="text-xs text-blue-600 font-semibold">
              {opp.completed_families.length} fam.
            </p>
          </div>
        ))}
      </div>

      {isMyTurn && (
        <div className="bg-white p-4 rounded-xl shadow space-y-3 border-2 border-blue-500">
          <h3 className="font-bold text-gray-800">Demander une carte</h3>

          <select
            className="w-full p-2 border rounded-lg"
            value={targetPlayerId}
            onChange={(e) => setTargetPlayerId(e.target.value)}
          >
            <option value="">1. Choisir un adversaire</option>
            {opponents.map((opp) => (
              <option key={opp.id} value={opp.id}>
                {opp.name} ({opp.hand.length} cartes)
              </option>
            ))}
          </select>

          <select
            className="w-full p-2 border rounded-lg"
            value={selectedFamilyId}
            onChange={(e) => setSelectedFamilyId(e.target.value)}
          >
            <option value="">2. Choisir une famille</option>
            {families.map((fam) => (
              <option key={fam.id} value={fam.id}>
                {fam.name}
              </option>
            ))}
          </select>

          {selectedFamilyId && room.mode !== 'expert' && (
            <select
              className="w-full p-2 border rounded-lg"
              value={selectedCardId}
              onChange={(e) => setSelectedCardId(e.target.value)}
            >
              <option value="">3. Choisir le signe</option>
              {missingCardsInFamily.map((card) => (
                <option key={card.id} value={card.id}>
                  {card.title}
                </option>
              ))}
            </select>
          )}

          {selectedFamilyId && room.mode === 'expert' && (
            <input
              type="text"
              placeholder="3. Tape le nom du signe..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className="w-full p-2 border rounded-lg"
            />
          )}

          <button
            onClick={handleAsk}
            disabled={!targetPlayerId || !selectedFamilyId}
            className="w-full py-2.5 bg-blue-600 text-white font-bold rounded-lg disabled:opacity-50"
          >
            Demander !
          </button>
        </div>
      )}

<div>
        <h3 className="font-bold text-gray-700 mb-2">
          Ma main ({myCards.length} cartes) — Familles posées : {currentPlayer.completed_families.length}
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {myCards.map((card) => {
            const fam = families.find((f) => f.id === card.family_id);
            return (
              <div
                key={card.id}
                className="bg-white rounded-xl shadow p-2.5 border-t-4 flex flex-col justify-between"
                style={{ borderTopColor: fam?.color || '#3b82f6' }}
              >
                {/* 👇 AJOUTE LE BLOC ICI 👇 */}
                {card.image_url && (
                  <img
                    src={`/images/${card.image_url}`}
                    alt={card.title}
                    className="w-full h-24 object-cover rounded-lg mb-2"
                  />
                )}

                <span className="text-[10px] font-bold uppercase text-gray-400">{fam?.name}</span>
                <p className="font-bold text-sm text-gray-800 mt-1">{card.title}</p>
                {card.hint && <p className="text-[11px] text-gray-500 mt-2">{card.hint}</p>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
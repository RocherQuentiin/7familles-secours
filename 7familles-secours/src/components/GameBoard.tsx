import { useState, useMemo, useEffect, useRef } from 'react';
import Fuse from 'fuse.js';
import { supabase } from '../lib/supabase';
import type { Card, Family, Player, Room } from '../types';
import { checkCompletedFamilies } from '../lib/gameLogic';
import { FamilyCompleteOverlay } from './FamilyCompleteOverlay';
import {
  ActionToastOverlay,
  type ActionAnimationEvent,
} from './ActionToastOverlay';

import {
  X,
  CheckCircle2,
  Users,
  ZoomIn,
  LogOut,
  HelpCircle,
  BookOpen,
} from 'lucide-react';
import { InfoModal } from './InfoModal';

interface GameBoardProps {
  room: Room;
  players: Player[];
  currentPlayer: Player;
  families: Family[];
  allCards: Card[];
  onLeave: () => void;
}

// Normalise un texte (minuscules, sans accents, sans ponctuation, tolérance singulier/pluriel)
const normalizeTerm = (text: string): string => {
  const stopWords = new Set([
    'de', 'du', 'des', 'la', 'le', 'les', 'un', 'une',
    'et', 'ou', 'a', 'au', 'aux', 'en', 'par', 'pour', 'sans', 'sur', 'dans', 'd', 'l',
  ]);
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !stopWords.has(w))
    .map((w) => (w.length >= 4 && (w.endsWith('s') || w.endsWith('x')) ? w.slice(0, -1) : w))
    .join(' ')
    .trim();
};

// Extrait les mots significatifs pour le filtre anti-piège du QCM
const getSignificantWords = (text: string): string[] => {
  return normalizeTerm(text)
    .split(/\s+/)
    .filter((w) => w.length >= 3);
};

// Vérifie si un intrus ressemble trop à une carte de la famille demandée
const isTooSimilar = (candidateTitle: string, familyCards: Card[]): boolean => {
  const candNorm = candidateTitle.toLowerCase().trim();
  const candWords = getSignificantWords(candidateTitle);

  return familyCards.some((fc) => {
    const fcNorm = fc.title.toLowerCase().trim();
    if (candNorm === fcNorm) return true;

    const fcWords = getSignificantWords(fc.title);
    return candWords.some((cw) =>
      fcWords.some((fw) => {
        if (cw === fw) return true;
        if (cw.length >= 5 && fw.length >= 5) {
          return cw.slice(0, 5) === fw.slice(0, 5);
        }
        return false;
      })
    );
  });
};

export function GameBoard({
  room,
  players,
  currentPlayer,
  families,
  allCards,
  onLeave,
}: GameBoardProps) {
  const [targetPlayerId, setTargetPlayerId] = useState<string>('');
  const [selectedFamilyId, setSelectedFamilyId] = useState<string>('');
  const [selectedCardId, setSelectedCardId] = useState<string>('');
  const [searchText, setSearchText] = useState<string>('');
  const [isAskModalOpen, setIsAskModalOpen] = useState<boolean>(false);
  const [selectedInHandId, setSelectedInHandId] = useState<string | null>(null);
  const [zoomedCard, setZoomedCard] = useState<Card | null>(null);
  const [activeFamilyFilter, setActiveFamilyFilter] = useState<string>('all');
  const [infoTab, setInfoTab] = useState<'rules' | 'help' | 'about' | null>(null);
  const [qcmOptions, setQcmOptions] = useState<Card[]>([]);
  const [failedExpertAttempt, setFailedExpertAttempt] = useState<{
    familyId: string;
    familyName: string;
    rawTerm: string;
    normalizedTerm: string;
    sentStatus: null | 'sent' | 'already_pending' | 'already_rejected';
  } | null>(null);

  const TURN_DURATION = 60; // secondes pour jouer
  const WARNING_DURATION = 15; // secondes pour cliquer sur "Je suis là !"
  const MAX_MISSED_TURNS = 3; // nombre de tours d'inactivité avant exclusion

  const [timeLeft, setTimeLeft] = useState<number>(TURN_DURATION);
  const [gameTimeLeft, setGameTimeLeft] = useState<number | null>(null);
  const [showIdlePopup, setShowIdlePopup] = useState<boolean>(false);
  const [idleCountdown, setIdleCountdown] = useState<number>(WARNING_DURATION);
  const [missedTurns, setMissedTurns] = useState<number>(0);

  const [celebration, setCelebration] = useState<{
    familyId: string;
    playerName: string;
    key: string;
  } | null>(null);
  const lastCelebrationKeyRef = useRef<string | null>(null);

  const [actionAnim, setActionAnim] = useState<ActionAnimationEvent | null>(null);
  const lastActionAnimKeyRef = useRef<string | null>(null);

  const isMyTurn = room.current_turn_player_id === currentPlayer.id;
  const currentTurnPlayer = players.find((p) => p.id === room.current_turn_player_id);
  const opponents = players.filter((p) => p.id !== currentPlayer.id);

  // 1. Déclenche l'animation 3D une seule fois par famille complétée chez tous les joueurs
  useEffect(() => {
    const action = room.last_action as {
      type?: string;
      family_id?: string;
      player_name?: string;
      text?: string;
    } | null;

    if (action?.type === 'family_complete' && action.family_id) {
      const uniqueKey = `${action.family_id}-${action.text}`;
      if (lastCelebrationKeyRef.current === uniqueKey) return;

      lastCelebrationKeyRef.current = uniqueKey;
      setCelebration({
        familyId: action.family_id,
        playerName: action.player_name || 'Un joueur',
        key: uniqueKey,
      });
    }
  }, [room.last_action]);

  // 2. Déclenche l'animation de prise / pioche / bonne pioche chez TOUS les joueurs
  useEffect(() => {
    const action = room.last_action;
    if (!action?.action_key || !action.anim_type) return;
    if (lastActionAnimKeyRef.current === action.action_key) return;

    lastActionAnimKeyRef.current = action.action_key;

    // Secret : sur une pioche ratée, seul le joueur qui pioche voit la face de la carte
    const hideFace = action.anim_type === 'ask_miss' && action.actor_id !== currentPlayer.id;
    const card = hideFace ? undefined : allCards.find((c) => c.id === action.card_id);

    setActionAnim({
      type: action.anim_type,
      card,
      key: action.action_key,
      hideFace,
    });
  }, [room.last_action, allCards, currentPlayer.id]);

  // Chrono global de la partie (uniquement si l'hôte a choisi une durée)
  useEffect(() => {
    if (!room.ends_at) {
      setGameTimeLeft(null);
      return;
    }

    const endTime = new Date(room.ends_at).getTime();

    const tick = async () => {
      const remaining = Math.max(0, Math.floor((endTime - Date.now()) / 1000));
      setGameTimeLeft(remaining);

      if (remaining === 0 && room.status === 'playing') {
        await supabase
          .from('rooms')
          .update({
            status: 'finished',
            last_action: {
              text: 'Temps écoulé ! Voici le classement final.',
              type: 'info',
            },
          })
          .eq('id', room.id);
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [room.ends_at, room.status, room.id]);

  // Cartes en main triées par famille puis par ID
  const myCards = useMemo(() => {
    const cards = allCards.filter((c) => currentPlayer.hand.includes(c.id));
    return cards.sort((a, b) => a.family_id.localeCompare(b.family_id) || a.id.localeCompare(b.id));
  }, [allCards, currentPlayer.hand]);

  const filteredCards = useMemo(() => {
    if (activeFamilyFilter === 'all') return myCards;
    return myCards.filter((c) => c.family_id === activeFamilyFilter);
  }, [myCards, activeFamilyFilter]);

  const myFamilyCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of myCards) {
      counts[c.family_id] = (counts[c.family_id] || 0) + 1;
    }
    return counts;
  }, [myCards]);

  // Découpe automatiquement en 2 rangées si > 7 cartes pour tout voir sans scroll
  const cardRows = useMemo(() => {
    if (filteredCards.length <= 7) return [filteredCards];
    const mid = Math.ceil(filteredCards.length / 2);
    return [filteredCards.slice(0, mid), filteredCards.slice(mid)];
  }, [filteredCards]);

  const missingCardsInFamily = useMemo(() => {
    return allCards.filter(
      (c) => c.family_id === selectedFamilyId && !currentPlayer.hand.includes(c.id)
    );
  }, [selectedFamilyId, allCards, currentPlayer.hand]);

  // Génère les 9 propositions QCM (toutes les cartes non possédées + intrus sans pièges)
  const generateQcmOptions = (familyId: string) => {
    if (room.mode !== 'qcm' || !familyId) {
      setQcmOptions([]);
      return;
    }

    const shuffleLocal = <T,>(arr: T[]) => [...arr].sort(() => Math.random() - 0.5);
    const allFamilyCards = allCards.filter((c) => c.family_id === familyId);
    const missingCards = allFamilyCards.filter((c) => !currentPlayer.hand.includes(c.id));
    const intrusPool = allCards.filter(
      (c) => c.family_id !== familyId && !isTooSimilar(c.title, allFamilyCards)
    );
    const intrusCount = Math.max(0, 9 - missingCards.length);
    const intrusCards = shuffleLocal(intrusPool).slice(0, intrusCount);

    setQcmOptions(shuffleLocal([...missingCards, ...intrusCards]));
  };

  const closeAskModal = () => {
    setIsAskModalOpen(false);
    setSelectedFamilyId('');
    setSelectedCardId('');
    setSearchText('');
    setQcmOptions([]);
  };

  // Envoie une proposition de synonyme à l'admin
  const handleSendSynonymRequest = async () => {
    if (!failedExpertAttempt) return;

    const { data: existing } = await supabase
      .from('synonym_requests')
      .select('status')
      .eq('family_id', failedExpertAttempt.familyId)
      .eq('normalized_term', failedExpertAttempt.normalizedTerm)
      .maybeSingle();

    if (existing) {
      setFailedExpertAttempt((prev) =>
        prev
          ? {
              ...prev,
              sentStatus:
                existing.status === 'rejected'
                  ? 'already_rejected'
                  : 'already_pending',
            }
          : null
      );
      return;
    }

    await supabase.from('synonym_requests').insert({
      family_id: failedExpertAttempt.familyId,
      raw_term: failedExpertAttempt.rawTerm,
      normalized_term: failedExpertAttempt.normalizedTerm,
      status: 'pending',
    });

    setFailedExpertAttempt((prev) => (prev ? { ...prev, sentStatus: 'sent' } : null));
  };

  // Trouve le prochain joueur (en sautant ceux qui ont une main vide si la pioche est vide)
  const getNextPlayer = (fromSeatOrder: number, canDraw: boolean) => {
    const ordered = [...players].sort((a, b) => a.seat_order - b.seat_order);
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

  // Action quand c'est mon tour et que ma main est vide : piocher s'il reste de la pioche, sinon passer
  const handleEmptyHandAction = async () => {
    setMissedTurns(0);
    const hasDrawPile = room.draw_pile.length > 0;

    if (hasDrawPile) {
      const newDrawPile = [...room.draw_pile];
      const drawnCardId = newDrawPile.shift();
      const newMyHand = drawnCardId ? [...currentPlayer.hand, drawnCardId] : [...currentPlayer.hand];

      const { completedFamilyIds, newHand } = checkCompletedFamilies(newMyHand, allCards);
      const completedFam = completedFamilyIds.length > 0
        ? families.find((f) => f.id === completedFamilyIds[0])
        : null;

      const totalCompletedAfter =
        players.reduce((sum, p) => sum + p.completed_families.length, 0) + completedFamilyIds.length;
      const isGameFinished = totalCompletedAfter >= families.length;

      await supabase
        .from('players')
        .update({
          hand: newHand,
          completed_families: [...currentPlayer.completed_families, ...completedFamilyIds],
        })
        .eq('id', currentPlayer.id);

      const nextPlayer = getNextPlayer(currentPlayer.seat_order, newDrawPile.length > 0);

      await supabase
        .from('rooms')
        .update({
          draw_pile: newDrawPile,
          current_turn_player_id: nextPlayer?.id || players[0].id,
          turn_started_at: new Date().toISOString(),
          status: isGameFinished ? 'finished' : room.status,
          last_action: completedFam
            ? {
                text: `${currentPlayer.name} a pioché et complété la famille "${completedFam.name}" !`,
                type: 'family_complete',
                family_id: completedFam.id,
                player_name: currentPlayer.name,
              }
            : {
                text: `${currentPlayer.name} n'avait plus de cartes et a pioché.`,
                type: 'miss',
                card_id: drawnCardId,
                actor_id: currentPlayer.id,
                anim_type: 'ask_miss',
                action_key: `empty-draw-${drawnCardId || 'empty'}-${Date.now()}`,
              },
        })
        .eq('id', room.id);
    } else {
      const nextPlayer = getNextPlayer(currentPlayer.seat_order, false);

      await supabase
        .from('rooms')
        .update({
          current_turn_player_id: nextPlayer?.id || players[0].id,
          turn_started_at: new Date().toISOString(),
          last_action: {
            text: `${currentPlayer.name} n'a plus de cartes et passe son tour.`,
            type: 'miss',
          },
        })
        .eq('id', room.id);
    }
  };

  // Gestion de l'expiration de la pop-up : avertissements 1/3 et 2/3, exclusion au 3/3
  const handleIdleTimeout = async () => {
    setShowIdlePopup(false);
    const nextMissed = missedTurns + 1;

    if (nextMissed >= MAX_MISSED_TURNS) {
      const returnedCards = [...currentPlayer.hand];
      const newDrawPile = [...room.draw_pile, ...returnedCards].sort(() => Math.random() - 0.5);

      const remainingPlayers = players.filter((p) => p.id !== currentPlayer.id);
      const nextPlayer =
        remainingPlayers.length > 0
          ? getNextPlayer(currentPlayer.seat_order, newDrawPile.length > 0)
          : null;

      if (nextPlayer && nextPlayer.id !== currentPlayer.id) {
        await supabase
          .from('rooms')
          .update({
            draw_pile: newDrawPile,
            current_turn_player_id: nextPlayer.id,
            turn_started_at: new Date().toISOString(),
            last_action: {
              text: `${currentPlayer.name} a été exclu après 3 tours d'inactivité. Ses ${returnedCards.length} carte(s) ont été remises dans la pioche.`,
              type: 'miss',
            },
          })
          .eq('id', room.id);
      }

      await supabase.from('players').delete().eq('id', currentPlayer.id);
      onLeave();
      return;
    }

    setMissedTurns(nextMissed);
    const nextPlayer = getNextPlayer(currentPlayer.seat_order, room.draw_pile.length > 0);

    await supabase
      .from('rooms')
      .update({
        current_turn_player_id: nextPlayer?.id || players[0].id,
        turn_started_at: new Date().toISOString(),
        last_action: {
          text: `${currentPlayer.name} n'a pas répondu — tour passé (${nextMissed}/${MAX_MISSED_TURNS} avant exclusion).`,
          type: 'miss',
        },
      })
      .eq('id', room.id);
  };

  const handleConfirmStillHere = async () => {
    setShowIdlePopup(false);
    setMissedTurns(0);
    setIdleCountdown(WARNING_DURATION);
    setTimeLeft(TURN_DURATION);
    await supabase
      .from('rooms')
      .update({ turn_started_at: new Date().toISOString() })
      .eq('id', room.id);
  };

  // 1. Décompte principal du tour (en pause pendant l'animation d'une famille)
  useEffect(() => {
    if (!isMyTurn || celebration) {
      setShowIdlePopup(false);
      if (!isMyTurn) setTimeLeft(TURN_DURATION);
      return;
    }

    const startTime = room.turn_started_at ? new Date(room.turn_started_at).getTime() : Date.now();

    const interval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      const remaining = Math.max(0, TURN_DURATION - elapsed);
      setTimeLeft(remaining);

      if (remaining === 0) {
        clearInterval(interval);
        setIdleCountdown(WARNING_DURATION);
        setShowIdlePopup(true);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isMyTurn, room.turn_started_at, celebration]);

  // 2. Décompte de la pop-up "Tu es toujours là ?"
  useEffect(() => {
    if (!showIdlePopup) return;

    const timer = setInterval(() => {
      setIdleCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleIdleTimeout();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [showIdlePopup]);

  const handleAsk = async () => {
    if (!targetPlayerId || !selectedFamilyId) return;
    const targetPlayer = players.find((p) => p.id === targetPlayerId);
    if (!targetPlayer) return;

    setMissedTurns(0);
    let askedCard: Card | undefined;

    if (room.mode === 'expert') {
      const normalizedInput = normalizeTerm(searchText);
      const candidates = missingCardsInFamily.map((c) => ({
        card: c,
        normTitle: normalizeTerm(c.title),
        normSynonyms: (c.synonyms || []).map((s) => normalizeTerm(s)),
      }));

      const fuse = new Fuse(candidates, {
        keys: ['normTitle', 'normSynonyms'],
        threshold: 0.35,
      });

      const result = fuse.search(normalizedInput);
      askedCard = result[0]?.item.card;

      if (!askedCard) {
        const fam = families.find((f) => f.id === selectedFamilyId);
        const nextPlayer = getNextPlayer(currentPlayer.seat_order, room.draw_pile.length > 0);

        setFailedExpertAttempt({
          familyId: selectedFamilyId,
          familyName: fam?.name || 'cette famille',
          rawTerm: searchText.trim(),
          normalizedTerm: normalizedInput,
          sentStatus: null,
        });

        await supabase
          .from('rooms')
          .update({
            current_turn_player_id: nextPlayer?.id || players[0].id,
            turn_started_at: new Date().toISOString(),
            last_action: {
              text: `"${searchText.trim()}" n'est pas reconnu dans "${fam?.name || 'cette famille'}". ${currentPlayer.name} passe son tour !`,
              type: 'miss',
            },
          })
          .eq('id', room.id);

        closeAskModal();
        return;
      }
    } else {
      askedCard = allCards.find((c) => c.id === selectedCardId);
    }

    if (!askedCard) {
      return alert("Aucun signe correspondant trouvé. Vérifie ton choix ou l'orthographe !");
    }

    // Mode QCM : si le joueur choisit un intrus, il passe son tour !
    if (room.mode === 'qcm' && askedCard.family_id !== selectedFamilyId) {
      const fam = families.find((f) => f.id === selectedFamilyId);
      const nextPlayer = getNextPlayer(currentPlayer.seat_order, room.draw_pile.length > 0);

      await supabase.from('actions').insert({
        room_id: room.id,
        family_id: selectedFamilyId,
        card_id: askedCard.id,
        action_type: 'qcm_error',
      });

      await supabase
        .from('rooms')
        .update({
          current_turn_player_id: nextPlayer?.id || players[0].id,
          turn_started_at: new Date().toISOString(),
          last_action: {
            text: `Erreur ! "${askedCard.title}" n'appartient pas à "${fam?.name || 'cette famille'}". ${currentPlayer.name} passe son tour !`,
            type: 'miss',
          },
        })
        .eq('id', room.id);

      closeAskModal();
      return;
    }

    const hasCard = targetPlayer.hand.includes(askedCard.id);

    if (hasCard) {
      // Succès : transfert de la carte et le joueur rejoue
      const newTargetHand = targetPlayer.hand.filter((id) => id !== askedCard!.id);
      const rawMyHand = [...currentPlayer.hand, askedCard.id];
      const { completedFamilyIds, newHand } = checkCompletedFamilies(rawMyHand, allCards);
      const completedFam = completedFamilyIds.length > 0
        ? families.find((f) => f.id === completedFamilyIds[0])
        : null;

      const totalCompletedAfter =
        players.reduce((sum, p) => sum + p.completed_families.length, 0) + completedFamilyIds.length;
      const isGameFinished = totalCompletedAfter >= families.length;

      await supabase.from('actions').insert({
        room_id: room.id,
        family_id: selectedFamilyId,
        card_id: askedCard.id,
        action_type: 'ask_success',
      });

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
          turn_started_at: new Date().toISOString(),
          status: isGameFinished ? 'finished' : room.status,
          last_action: completedFam
            ? {
                text: `${currentPlayer.name} a complété la famille "${completedFam.name}" !`,
                type: 'family_complete',
                family_id: completedFam.id,
                player_name: currentPlayer.name,
              }
            : {
                text: `${currentPlayer.name} a pris "${askedCard.title}" à ${targetPlayer.name} !`,
                type: 'success',
                card_id: askedCard.id,
                actor_id: currentPlayer.id,
                anim_type: 'ask_success',
                action_key: `steal-${askedCard.id}-${Date.now()}`,
              },
        })
        .eq('id', room.id);
    } else {
      // Échec : pioche (avec gestion de la "Bonne pioche" !)
      const newDrawPile = [...room.draw_pile];
      const drawnCardId = newDrawPile.shift();
      let newMyHand = [...currentPlayer.hand];
      if (drawnCardId) newMyHand.push(drawnCardId);

      const { completedFamilyIds, newHand } = checkCompletedFamilies(newMyHand, allCards);
      const isGoodDraw = drawnCardId === askedCard.id;
      const completedFam = completedFamilyIds.length > 0
        ? families.find((f) => f.id === completedFamilyIds[0])
        : null;

      const totalCompletedAfter =
        players.reduce((sum, p) => sum + p.completed_families.length, 0) + completedFamilyIds.length;
      const isGameFinished = totalCompletedAfter >= families.length;

      await supabase.from('actions').insert({
        room_id: room.id,
        family_id: selectedFamilyId,
        card_id: askedCard.id,
        action_type: isGoodDraw ? 'good_draw' : 'ask_miss',
      });

      await supabase
        .from('players')
        .update({
          hand: newHand,
          completed_families: [...currentPlayer.completed_families, ...completedFamilyIds],
        })
        .eq('id', currentPlayer.id);

      const nextPlayer = getNextPlayer(currentPlayer.seat_order, newDrawPile.length > 0);

      await supabase
        .from('rooms')
        .update({
          draw_pile: newDrawPile,
          current_turn_player_id: isGoodDraw
            ? currentPlayer.id
            : nextPlayer?.id || players[0].id,
          turn_started_at: new Date().toISOString(),
          status: isGameFinished ? 'finished' : room.status,
          last_action: completedFam
            ? {
                text: `${currentPlayer.name} a pioché et complété la famille "${completedFam.name}" !`,
                type: 'family_complete',
                family_id: completedFam.id,
                player_name: currentPlayer.name,
              }
            : {
                text: isGoodDraw
                  ? `Bonne pioche ! ${currentPlayer.name} a pioché "${askedCard.title}" et rejoue !`
                  : `${currentPlayer.name} a demandé "${askedCard.title}" à ${targetPlayer.name}... Pioche !`,
                type: isGoodDraw ? 'success' : 'miss',
                card_id: drawnCardId,
                actor_id: currentPlayer.id,
                anim_type: isGoodDraw ? 'good_draw' : 'ask_miss',
                action_key: `draw-${drawnCardId || 'empty'}-${Date.now()}`,
              },
        })
        .eq('id', room.id);
    }

    closeAskModal();
  };

  // Rendu d'une rangée de cartes en éventail
  const renderFanRow = (rowCards: Card[], rowIndex: number) => {
    const count = rowCards.length;
    const mid = (count - 1) / 2;

    return (
      <div
        key={rowIndex}
        className="relative flex justify-center items-end w-full"
        style={{ height: cardRows.length > 1 ? '120px' : '140px' }}
      >
        {rowCards.map((card, i) => {
          const fam = families.find((f) => f.id === card.family_id);
          const offset = i - mid;
          const isSelected = selectedInHandId === card.id;

          const maxAngle = count <= 4 ? 10 : count <= 6 ? 14 : 18;
          const rotate = isSelected ? 0 : count > 1 ? (offset / Math.max(mid, 1)) * maxAngle : 0;
          const arcY = isSelected ? -28 : Math.abs(offset) * Math.abs(offset) * (count <= 5 ? 3.5 : 2.2);
          const overlapPx = count <= 2 ? 0 : count <= 4 ? -18 : count <= 5 ? -28 : count <= 6 ? -36 : -44;

          return (
            <div
              key={card.id}
              onClick={() => {
                if (isSelected) {
                  setZoomedCard(card);
                } else {
                  setSelectedInHandId(card.id);
                }
              }}
              style={{
                width: '88px',
                height: '130px',
                maxHeight: '28vh',
                marginLeft: i === 0 ? '0px' : `${overlapPx}px`,
                transform: `translateY(${arcY}px) rotate(${rotate}deg) scale(${isSelected ? 1.12 : 1})`,
                zIndex: isSelected ? 50 : i + 1,
                borderColor: card.image_url ? 'transparent' : fam?.color || '#3b82f6',
              }}
              className={`relative flex-shrink-0 rounded-xl shadow-[0_6px_18px_rgba(0,0,0,0.45)] overflow-hidden transition-all duration-200 ease-out origin-bottom cursor-pointer ${
                card.image_url ? 'bg-transparent' : 'bg-white text-slate-900 border-2'
              } ${isSelected ? 'ring-2 ring-sss-gold shadow-sss-gold/30' : ''}`}
            >
              {card.image_url ? (
                <img
                  src={`/images/${card.image_url}`}
                  alt={card.title}
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  className="pointer-events-none"
                />
              ) : (
                <div className="p-2 flex flex-col justify-between h-full">
                  <span
                    className="text-[9px] font-black uppercase leading-tight"
                    style={{ color: fam?.color || '#3b82f6' }}
                  >
                    {fam?.name}
                  </span>
                  <p className="font-bold text-[10px] text-slate-800 leading-tight">{card.title}</p>
                </div>
              )}

              {isSelected && (
                <div className="absolute top-1 right-1 bg-slate-900/75 text-white p-1 rounded-full">
                  <ZoomIn size={12} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) setSelectedInHandId(null);
      }}
      className="fixed inset-0 h-[100dvh] bg-gradient-to-b from-sss-navy-dark via-sss-navy to-sss-navy-dark text-white flex flex-col justify-between overflow-hidden select-none"
    >
      <img
        src="/images/cover.webp"
        alt=""
        className="pointer-events-none select-none absolute inset-0 m-auto h-[85%] w-auto max-w-[90%] object-contain opacity-10"
      />

      {/* 1. HEADER COMPACT (responsive mobile : le bouton Quitter ne sort plus jamais de l'écran) */}
      <div className="px-2 pt-2.5 pb-1 flex items-center justify-between gap-1.5 flex-shrink-0 w-full min-w-0">
        <div
          className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold tracking-wide flex items-center gap-1 shadow whitespace-nowrap truncate min-w-0 flex-shrink ${
            isMyTurn
              ? timeLeft <= 10
                ? 'bg-sss-red text-white animate-pulse'
                : 'bg-sss-gold text-sss-navy-dark animate-pulse'
              : 'bg-white/10 text-slate-200 backdrop-blur'
          }`}
        >
          {isMyTurn ? `À TOI (${timeLeft}s)` : `${currentTurnPlayer?.name || '...'}`}
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          {gameTimeLeft !== null && (
            <div
              className={`px-2 py-1 rounded-full text-[11px] font-bold tabular-nums whitespace-nowrap ${
                gameTimeLeft <= 60
                  ? 'bg-sss-red text-white animate-pulse'
                  : 'bg-white/10 text-slate-100 backdrop-blur'
              }`}
            >
              {Math.floor(gameTimeLeft / 60)}:{String(gameTimeLeft % 60).padStart(2, '0')}
            </div>
          )}
          <div className="bg-white/10 backdrop-blur px-2 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 whitespace-nowrap">
            <CheckCircle2 size={13} className="text-sss-gold" />
            {currentPlayer.completed_families.length}
          </div>
          <div className="bg-white/10 backdrop-blur px-2 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 whitespace-nowrap">
            <img
              src="/images/cover.webp"
              alt="Pioche"
              className="w-3 h-4 rounded-[2px] object-cover border border-sss-gold/60 flex-shrink-0"
            />
            <span>{room.draw_pile.length}</span>
          </div>
          <button
            onClick={() => setInfoTab('rules')}
            title="Règles du jeu"
            className="bg-white/10 hover:bg-white/20 text-white p-1.5 rounded-full transition"
          >
            <HelpCircle size={13} />
          </button>
          <button
            onClick={() => setInfoTab('help')}
            title="Carte Aide"
            className="bg-white/10 hover:bg-white/20 text-white p-1.5 rounded-full transition"
          >
            <BookOpen size={13} />
          </button>
          <button
            onClick={onLeave}
            title="Quitter la partie"
            className="bg-sss-red/30 hover:bg-sss-red/50 text-red-100 p-1.5 rounded-full transition"
          >
            <LogOut size={13} />
          </button>
        </div>
      </div>

      {/* 2. ADVERSAIRES */}
      <div className="px-3 py-1 flex gap-2 overflow-x-auto no-scrollbar flex-shrink-0">
        {opponents.map((opp) => {
          const isTheirTurn = room.current_turn_player_id === opp.id;
          return (
            <button
              key={opp.id}
              onClick={() => {
                if (isMyTurn) {
                  setTargetPlayerId(opp.id);
                  setIsAskModalOpen(true);
                }
              }}
              className={`min-w-[88px] flex-shrink-0 p-2 rounded-2xl border transition active:scale-95 text-left ${
                isTheirTurn
                  ? 'bg-sss-gold/20 border-sss-gold shadow-lg shadow-sss-gold/10'
                  : 'bg-white/10 border-white/10 backdrop-blur'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs truncate max-w-[56px]">{opp.name}</span>
                <Users size={11} className="opacity-60" />
              </div>
              <div className="flex items-center justify-between mt-1">
                <span className="flex items-center gap-1 text-[11px] font-semibold text-sky-200">
                  <img
                    src="/images/cover.webp"
                    alt="Dos de carte"
                    className="w-3.5 h-5 rounded-[3px] object-cover border border-sss-gold/60 shadow-sm"
                  />
                  {opp.hand.length}
                </span>
                <span className="text-[11px] font-bold text-sss-gold">
                  {opp.completed_families.length} fam.
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 3. CENTRE DU TAPIS : Action & Formulaire de demande intégré */}
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) setSelectedInHandId(null);
        }}
        className="px-3 py-1 flex-1 flex flex-col items-center justify-start min-h-0 overflow-y-auto"
      >
        {isAskModalOpen && isMyTurn ? (
          <div className="my-auto w-full max-w-md bg-white text-sss-navy-dark rounded-2xl p-2.5 space-y-2 shadow-2xl border-t-4 border-sss-gold">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm text-sss-navy uppercase tracking-wide">
                Demander une carte
              </h3>
              <button
                onClick={closeAskModal}
                className="p-1 bg-slate-100 rounded-full text-slate-600 hover:bg-slate-200"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <select
                className="w-full p-2 bg-sss-surface rounded-xl font-medium text-xs border border-slate-300"
                value={targetPlayerId}
                onChange={(e) => setTargetPlayerId(e.target.value)}
              >
                <option value="">1. Adversaire</option>
                {opponents.map((opp) => (
                  <option key={opp.id} value={opp.id}>
                    {opp.name} ({opp.hand.length})
                  </option>
                ))}
              </select>

              <select
                className="w-full p-2 bg-sss-surface rounded-xl font-medium text-xs border border-slate-300"
                value={selectedFamilyId}
                onChange={(e) => {
                  const famId = e.target.value;
                  setSelectedFamilyId(famId);
                  setSelectedCardId('');
                  generateQcmOptions(famId);
                }}
              >
                <option value="">2. Famille</option>
                {families
                  .filter((fam) => myFamilyCounts[fam.id] > 0)
                  .map((fam) => (
                    <option key={fam.id} value={fam.id}>
                      {fam.name} ({myFamilyCounts[fam.id]}/7)
                    </option>
                  ))}
              </select>
            </div>

            {selectedFamilyId && room.mode === 'choice' && (
              <select
                className="w-full p-2 bg-sss-surface rounded-xl font-medium text-xs border border-slate-300"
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

            {selectedFamilyId && room.mode === 'qcm' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold text-slate-600">
                    3. Trouve un signe (intrus = tour passé !) :
                  </p>
                  <span className="text-[10px] font-bold text-sss-blue bg-sky-50 px-2 py-0.5 rounded-full border border-sky-200">
                    {qcmOptions.length} choix
                  </span>
                </div>

                <div className="relative">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-32 overflow-y-auto pr-1 pb-4">
                    {qcmOptions.map((card) => {
                      const isPicked = selectedCardId === card.id;
                      return (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() => setSelectedCardId(card.id)}
                          className={`w-full text-left px-2 py-1.5 rounded-lg border text-[11px] leading-tight font-semibold transition ${
                            isPicked
                              ? 'bg-sss-navy text-white border-sss-navy shadow'
                              : 'bg-sss-surface text-sss-navy-dark border-slate-200 hover:border-sss-gold'
                          }`}
                        >
                          {card.title}
                        </button>
                      );
                    })}
                  </div>
                  <div className="pointer-events-none absolute bottom-0 left-0 right-1 h-5 bg-gradient-to-t from-white to-transparent rounded-b-lg" />
                </div>

                <p className="text-[10px] text-slate-400 text-center -mt-0.5">
                  Fais défiler la liste si besoin ↓
                </p>
              </div>
            )}

            {selectedFamilyId && room.mode === 'expert' && (
              <input
                type="text"
                placeholder="3. Tape le nom du signe..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                className="w-full p-2 bg-sss-surface rounded-xl font-medium text-xs border border-slate-300"
              />
            )}

            <button
              onClick={handleAsk}
              disabled={
                !targetPlayerId ||
                !selectedFamilyId ||
                (room.mode !== 'expert' ? !selectedCardId : !searchText.trim())
              }
              className="w-full py-2.5 bg-sss-gold hover:bg-sss-gold-hover text-sss-navy-dark font-black rounded-xl shadow disabled:opacity-40 uppercase tracking-wide text-xs"
            >
              Valider la demande
            </button>
          </div>
        ) : (
          <div className="my-auto flex flex-col items-center w-full gap-2">
            {room.last_action ? (
              <div
                className={`w-full max-w-sm px-3.5 py-2.5 rounded-2xl text-center text-xs font-semibold shadow-xl border backdrop-blur ${
                  room.last_action.type === 'success' || room.last_action.type === 'family_complete'
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-100'
                    : room.last_action.type === 'miss'
                    ? 'bg-orange-500/20 border-orange-400/50 text-orange-100'
                    : 'bg-sky-500/20 border-sky-400/50 text-sky-100'
                }`}
              >
                {room.last_action.text}
              </div>
            ) : (
              <p className="text-white/40 text-xs">En attente de la première action...</p>
            )}

            {/* Bandeau de proposition de synonyme à l'admin après un échec en mode Expert */}
            {failedExpertAttempt && (
              <div className="w-full max-w-sm bg-white/10 backdrop-blur border border-white/20 rounded-xl p-2.5 text-center space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[11px] text-slate-200 text-left leading-tight">
                    Tu penses que{' '}
                    <strong className="text-sss-gold">« {failedExpertAttempt.rawTerm} »</strong>{' '}
                    devrait être accepté pour <strong>{failedExpertAttempt.familyName}</strong> ?
                  </p>
                  <button
                    onClick={() => setFailedExpertAttempt(null)}
                    className="text-white/50 hover:text-white p-0.5 flex-shrink-0"
                  >
                    <X size={13} />
                  </button>
                </div>

                {failedExpertAttempt.sentStatus === null && (
                  <button
                    onClick={handleSendSynonymRequest}
                    className="w-full py-1.5 bg-sss-gold/20 hover:bg-sss-gold/30 border border-sss-gold/60 text-sss-gold font-bold rounded-lg text-[11px] transition"
                  >
                    Proposer ce mot à l'admin
                  </button>
                )}

                {failedExpertAttempt.sentStatus === 'sent' && (
                  <p className="text-[11px] font-bold text-emerald-300">
                    Proposition envoyée à l'admin ! Merci.
                  </p>
                )}

                {failedExpertAttempt.sentStatus === 'already_pending' && (
                  <p className="text-[11px] font-bold text-sky-300">
                    Ce mot est déjà en cours de validation par l'admin.
                  </p>
                )}

                {failedExpertAttempt.sentStatus === 'already_rejected' && (
                  <p className="text-[11px] font-bold text-orange-300">
                    Ce mot a déjà été examiné et refusé par l'admin pour cette famille.
                  </p>
                )}
              </div>
            )}

            {isMyTurn && (
              currentPlayer.hand.length === 0 ? (
                <div className="mt-1 text-center space-y-2">
                  <p className="text-xs text-amber-200 font-semibold">
                    {room.draw_pile.length > 0
                      ? "Tu n'as plus de cartes en main : pioche une carte."
                      : "Tu n'as plus de cartes et la pioche est vide."}
                  </p>
                  <button
                    onClick={handleEmptyHandAction}
                    className="px-6 py-2.5 bg-sss-gold hover:bg-sss-gold-hover text-sss-navy-dark font-black rounded-full shadow-lg active:scale-95 transition text-xs tracking-wide uppercase"
                  >
                    {room.draw_pile.length > 0 ? 'Piocher une carte' : 'Passer mon tour'}
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setIsAskModalOpen(true)}
                  className="mt-1 px-6 py-2.5 bg-sss-gold hover:bg-sss-gold-hover text-sss-navy-dark font-black rounded-full shadow-lg shadow-black/20 active:scale-95 transition text-xs tracking-wide uppercase"
                >
                  Demander une carte
                </button>
              )
            )}
          </div>
        )}
      </div>

      {/* 4. MA MAIN EN ÉVENTAIL */}
      <div className="flex-shrink-0 bg-sss-navy-dark/70 backdrop-blur-sm border-t border-white/10 pt-2 pb-2 px-2">
        <div className="px-1 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            onClick={() => {
              setActiveFamilyFilter('all');
              setSelectedInHandId(null);
            }}
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold flex-shrink-0 transition ${
              activeFamilyFilter === 'all'
                ? 'bg-white text-sss-navy-dark'
                : 'bg-white/10 text-slate-300'
            }`}
          >
            Toutes ({myCards.length})
          </button>
          {families
            .filter((f) => myFamilyCounts[f.id])
            .map((fam) => (
              <button
                key={fam.id}
                onClick={() => {
                  setActiveFamilyFilter(fam.id);
                  setSelectedInHandId(null);
                }}
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold flex-shrink-0 flex items-center gap-1 transition ${
                  activeFamilyFilter === fam.id
                    ? 'bg-white text-sss-navy-dark'
                    : 'bg-white/10 text-slate-200'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: fam.color || '#3b82f6' }}
                />
                {fam.name.split(' ')[0]} ({myFamilyCounts[fam.id]})
              </button>
            ))}
        </div>

        <div className="flex flex-col items-center justify-end -space-y-4">
          {cardRows.map((row, idx) => renderFanRow(row, idx))}
        </div>
      </div>

      {/* 5. ZOOM SUR UNE CARTE (z-[60] pour s'afficher au-dessus de l'overlay de famille) */}
      {zoomedCard && (
        <div
          onClick={() => setZoomedCard(null)}
          className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-6"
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

      {/* 6. POP-UP D'INACTIVITÉ */}
      {showIdlePopup && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xs bg-white text-sss-navy-dark rounded-3xl p-5 text-center space-y-4 shadow-2xl border-t-4 border-sss-red">
            <h3 className="font-black text-lg text-sss-navy">Tu es toujours là ?</h3>
            <p className="text-xs text-slate-600">
              {missedTurns + 1 >= MAX_MISSED_TURNS ? (
                <>
                  <strong>
                    Dernier avertissement ({missedTurns + 1}/{MAX_MISSED_TURNS}) !
                  </strong>{' '}
                  Sans réponse dans{' '}
                  <strong className="text-sss-red text-sm">{idleCountdown}s</strong>, tu quitteras la
                  partie et tes cartes seront remises dans la pioche.
                </>
              ) : (
                <>
                  Temps écoulé ! Sans réponse dans{' '}
                  <strong className="text-sss-red text-sm">{idleCountdown}s</strong>, ton tour sera
                  passé (avertissement{' '}
                  <strong>
                    {missedTurns + 1}/{MAX_MISSED_TURNS}
                  </strong>
                  ).
                </>
              )}
            </p>
            <button
              onClick={handleConfirmStillHere}
              className="w-full py-3 bg-sss-gold hover:bg-sss-gold-hover text-sss-navy-dark font-black rounded-xl shadow uppercase tracking-wide text-xs"
            >
              Je suis là !
            </button>
          </div>
        </div>
      )}

      {/* 7. MODALE RÈGLES / CARTE AIDE / À PROPOS */}
      {infoTab && (
        <InfoModal initialTab={infoTab} onClose={() => setInfoTab(null)} allCards={allCards} />
      )}

      {/* 8. ANIMATION DE FAMILLE COMPLÉTÉE */}
      {celebration && (() => {
        const fam = families.find((f) => f.id === celebration.familyId);
        const famCards = allCards
          .filter((c) => c.family_id === celebration.familyId)
          .sort((a, b) => a.id.localeCompare(b.id));
        if (!fam || famCards.length === 0) return null;
        return (
          <FamilyCompleteOverlay
            family={fam}
            cards={famCards}
            playerName={celebration.playerName}
            onClose={() => setCelebration(null)}
            onZoomCard={(card) => setZoomedCard(card)}
          />
        );
      })()}

      {/* 9. ANIMATION PRISE / PIOCHE / BONNE PIOCHE (synchronisée chez tous les joueurs) */}
      {actionAnim && (
        <ActionToastOverlay
          key={actionAnim.key}
          event={actionAnim}
          onDone={() => setActionAnim(null)}
        />
      )}
    </div>
  );
}
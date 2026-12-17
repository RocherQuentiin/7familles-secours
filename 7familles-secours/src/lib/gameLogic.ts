import type { Card } from '../types';

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

export function shuffle<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function checkCompletedFamilies(hand: string[], allCards: Card[]) {
  const cardsInHand = allCards.filter((c) => hand.includes(c.id));
  const counts: Record<string, string[]> = {};

  for (const card of cardsInHand) {
    if (!counts[card.family_id]) counts[card.family_id] = [];
    counts[card.family_id].push(card.id);
  }

  const completedFamilyIds: string[] = [];
  const remainingHand = new Set(hand);

  for (const [familyId, cardIds] of Object.entries(counts)) {
    const totalInFamily = allCards.filter((c) => c.family_id === familyId).length;
    if (cardIds.length === totalInFamily && totalInFamily > 0) {
      completedFamilyIds.push(familyId);
      cardIds.forEach((id) => remainingHand.delete(id));
    }
  }

  return {
    completedFamilyIds,
    newHand: Array.from(remainingHand),
  };
}
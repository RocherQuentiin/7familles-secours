import { useEffect, useRef, useState } from 'react';
import type { Card, Family } from '../types';
import { Sparkles, X, ZoomIn } from 'lucide-react';

interface FamilyCompleteOverlayProps {
  family: Family;
  cards: Card[];
  playerName: string;
  onClose: () => void;
  onZoomCard: (card: Card) => void;
}

export function FamilyCompleteOverlay({
  family,
  cards,
  playerName,
  onClose,
  onZoomCard,
}: FamilyCompleteOverlayProps) {
  const [visibleCount, setVisibleCount] = useState(0);
  const [flippedCount, setFlippedCount] = useState(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];

    // Phase 1 : apparition une à une sur le verso (120ms d'écart)
    cards.forEach((_, idx) => {
      timers.push(
        setTimeout(() => {
          setVisibleCount((prev) => Math.max(prev, idx + 1));
        }, idx * 120)
      );
    });

    // Phase 2 : retournement 3D une à une vers le recto (240ms d'écart)
    const flipStartDelay = cards.length * 120 + 300;
    cards.forEach((_, idx) => {
      timers.push(
        setTimeout(() => {
          setFlippedCount((prev) => Math.max(prev, idx + 1));
        }, flipStartDelay + idx * 240)
      );
    });

    return () => timers.forEach(clearTimeout);
    // Déclenché une seule fois pour cette famille (ne redémarre plus pendant le polling)
  }, [family.id]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-sss-navy-dark/90 backdrop-blur-md flex flex-col items-center justify-center p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-sss-navy/95 border-2 rounded-3xl p-4 sm:p-6 shadow-2xl space-y-4"
        style={{ borderColor: family.color || '#E0B42B' }}
      >
        {/* En-tête */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-sss-gold">
                Famille complétée par {playerName} !
              </p>
              <h2 className="text-lg sm:text-xl font-black text-white leading-tight">
                {family.name}
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-full text-xs font-bold flex items-center gap-1 transition"
          >
            Passer <X size={14} />
          </button>
        </div>

        {/* Grille des 7 cartes (clic pour zoomer une fois retournée) */}
        <div className="flex flex-wrap justify-center gap-2 sm:gap-3 pt-1">
          {cards.map((card, idx) => {
            const isVisible = idx < visibleCount;
            const isFlipped = idx < flippedCount;

            return (
              <div
                key={card.id}
                onClick={() => {
                  if (isFlipped) onZoomCard(card);
                }}
                className={`flip-perspective relative w-[72px] h-[106px] sm:w-[92px] sm:h-[136px] transition-all duration-300 ${
                  isVisible ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-75 translate-y-4'
                } ${isFlipped ? 'cursor-pointer hover:scale-105' : ''}`}
              >
                <div className={`flip-card-inner ${isFlipped ? 'is-flipped' : ''}`}>
                  {/* Verso (cover) */}
                  <div className="flip-card-face rounded-xl overflow-hidden border-2 border-sss-gold/70 shadow-lg bg-sss-navy-dark">
                    <img
                      src="/images/cover.webp"
                      alt="Dos de carte"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  {/* Recto (symptôme) */}
                  <div
                    className="flip-card-face flip-card-back rounded-xl overflow-hidden shadow-lg bg-white border-2"
                    style={{ borderColor: family.color || '#3b82f6' }}
                  >
                    {card.image_url ? (
                      <img
                        src={`/images/${card.image_url}`}
                        alt={card.title}
                        className="w-full h-full object-contain bg-transparent"
                      />
                    ) : (
                      <div className="p-1.5 h-full flex flex-col justify-center items-center text-center">
                        <p className="text-[10px] font-bold text-slate-900 leading-tight">
                          {card.title}
                        </p>
                      </div>
                    )}
                    {isFlipped && (
                      <div className="absolute top-1 right-1 bg-slate-900/70 text-white p-0.5 rounded-full">
                        <ZoomIn size={10} />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-center text-[11px] text-white/50">
          Clique sur une carte retournée pour la zoomer • Appuie sur « Passer » pour continuer
        </p>
      </div>
    </div>
  );
}
import { useEffect, useRef, useState } from 'react';
import type { Card } from '../types';

export interface ActionAnimationEvent {
  type: 'ask_success' | 'ask_miss' | 'good_draw';
  card?: Card;
  label?: string;
  key: string;
  hideFace?: boolean; // true = les adversaires ne voient que le dos de la carte
}

interface ActionToastOverlayProps {
  event: ActionAnimationEvent;
  onDone: () => void;
}

export function ActionToastOverlay({ event, onDone }: ActionToastOverlayProps) {
  const isDraw = event.type === 'ask_miss' || event.type === 'good_draw';
  const isGoodDraw = event.type === 'good_draw';
  const shouldReveal = !event.hideFace;
  const [flipped, setFlipped] = useState(!isDraw && shouldReveal);

  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!shouldReveal) {
      setFlipped(false);
    } else if (!isDraw) {
      setFlipped(true);
    } else {
      setFlipped(false);
    }

    const flipTimer = isDraw && shouldReveal ? setTimeout(() => setFlipped(true), 420) : null;
    const doneTimer = setTimeout(() => onDoneRef.current(), isDraw ? 1700 : 1500);

    return () => {
      if (flipTimer) clearTimeout(flipTimer);
      clearTimeout(doneTimer);
    };
  }, [event.key, isDraw, shouldReveal]);

  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center p-4">
      <div
        className={`flip-perspective w-[112px] h-[164px] rounded-2xl ${
          isDraw ? 'animate-draw-in' : 'animate-steal-in'
        } ${isGoodDraw ? 'animate-good-draw-glow' : ''}`}
      >
        <div className={`flip-card-inner w-full h-full ${flipped ? 'is-flipped' : ''}`}>
          {/* Verso (cover) */}
          <div className="flip-card-face rounded-2xl overflow-hidden border-2 border-sss-gold shadow-2xl bg-sss-navy">
            <img
              src="/images/cover.webp"
              alt="Dos de carte"
              className="w-full h-full object-cover"
            />
          </div>

          {/* Recto (affiché uniquement si shouldReveal est vrai) */}
          <div
            className={`flip-card-face flip-card-back rounded-2xl overflow-hidden border-2 shadow-2xl bg-white text-sss-navy-dark flex items-center justify-center ${
              event.type === 'ask_success'
                ? 'border-emerald-400'
                : isGoodDraw
                ? 'border-sss-gold'
                : 'border-orange-400'
            }`}
          >
            {event.card?.image_url ? (
              <img
                src={`/images/${event.card.image_url}`}
                alt={event.card.title}
                className="w-full h-full object-contain"
              />
            ) : (
              <p className="p-2 text-center text-xs font-black leading-tight">
                {event.card?.title || (isDraw ? 'Pioche !' : 'Carte prise !')}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
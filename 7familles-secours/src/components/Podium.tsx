import { useEffect, useState } from 'react';
import type { Family, Player } from '../types';
import { Trophy, RotateCcw, Medal } from 'lucide-react';

interface PodiumProps {
  players: Player[];
  families: Family[];
  currentPlayerId: string;
  onLeave: () => void;
}

export function Podium({ players, families, currentPlayerId, onLeave }: PodiumProps) {
  const [animate, setAnimate] = useState(false);

  // Déclenche l'animation de montée des marches juste après l'ouverture
  useEffect(() => {
    const timer = setTimeout(() => setAnimate(true), 100);
    return () => clearTimeout(timer);
  }, []);

  // Classement décroissant par nombre de familles complétées
  const ranked = [...players].sort(
    (a, b) => b.completed_families.length - a.completed_families.length
  );

  const first = ranked[0];
  const second = ranked[1];
  const third = ranked[2];
  const others = ranked.slice(3);

  const renderStep = (
    player: Player | undefined,
    rank: 1 | 2 | 3,
    heightClass: string,
    colorClass: string,
    delayClass: string
  ) => {
    if (!player) return <div className="w-24 sm:w-28" />;
    const isMe = player.id === currentPlayerId;

    return (
      <div className="flex flex-col items-center justify-end w-24 sm:w-28">
        {/* Badge joueur au-dessus de la marche */}
        <div
          className={`mb-2 text-center transition-all duration-700 ${delayClass} ${
            animate ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
          }`}
        >
          {rank === 1 && <Trophy size={26} className="mx-auto text-sss-gold mb-1 animate-bounce" />}
          {rank === 2 && <Medal size={20} className="mx-auto text-slate-300 mb-1" />}
          {rank === 3 && <Medal size={20} className="mx-auto text-amber-600 mb-1" />}
          <p className={`text-xs sm:text-sm font-black truncate max-w-[96px] ${isMe ? 'text-sss-gold' : 'text-white'}`}>
            {player.name} {isMe && '(toi)'}
          </p>
          <p className="text-[11px] font-bold text-sky-200">
            {player.completed_families.length} fam.
          </p>
        </div>

        {/* Marche du podium */}
        <div
          className={`w-full rounded-t-2xl ${colorClass} flex items-start justify-center pt-3 font-black text-2xl text-sss-navy-dark shadow-xl transition-all duration-700 ease-out ${delayClass} ${
            animate ? heightClass : 'h-4'
          }`}
        >
          {rank}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 bg-gradient-to-b from-sss-navy-dark via-sss-navy to-sss-navy-dark text-white flex flex-col items-center justify-between p-4 sm:p-6 overflow-y-auto">
      {/* En-tête */}
      <div className="text-center space-y-1 pt-4">
        <p className="text-xs font-bold uppercase tracking-widest text-sss-gold">
          Partie terminée !
        </p>
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
          {first ? `Bravo ${first.name} !` : 'Classement final'}
        </h1>
      </div>

      {/* Podium (ordre visuel : 2e | 1er | 3e) */}
      <div className="flex items-end justify-center gap-2 sm:gap-4 mt-8 mb-6 h-56">
        {renderStep(second, 2, 'h-24', 'bg-slate-300', 'delay-200')}
        {renderStep(first, 1, 'h-36', 'bg-sss-gold', 'delay-500')}
        {renderStep(third, 3, 'h-16', 'bg-amber-600/90', 'delay-75')}
      </div>

      {/* Suite du classement (4e à 6e) + détail des familles */}
      <div className="w-full max-w-md space-y-3">
        {others.length > 0 && (
          <div className="bg-white/10 backdrop-blur rounded-2xl p-3 space-y-2 border border-white/10">
            {others.map((p, idx) => (
              <div key={p.id} className="flex items-center justify-between text-xs font-semibold">
                <span>
                  <span className="text-white/60 mr-2">{idx + 4}.</span>
                  {p.name} {p.id === currentPlayerId && '(toi)'}
                </span>
                <span className="text-sss-gold font-bold">
                  {p.completed_families.length} fam.
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Récapitulatif rapide des familles gagnées par joueur */}
        <div className="bg-white/5 rounded-2xl p-3 space-y-2 border border-white/10 max-h-36 overflow-y-auto">
          <p className="text-[11px] font-bold uppercase tracking-wider text-white/60">
            Familles réunies
          </p>
          {ranked.map((p) => (
            <div key={p.id} className="text-xs">
              <span className="font-bold text-white">{p.name} : </span>
              <span className="text-sky-200">
                {p.completed_families.length > 0
                  ? p.completed_families
                      .map((id) => families.find((f) => f.id === id)?.name || id)
                      .join(', ')
                  : 'Aucune'}
              </span>
            </div>
          ))}
        </div>

        <button
          onClick={onLeave}
          className="w-full py-3.5 bg-sss-gold hover:bg-sss-gold-hover text-sss-navy-dark font-black rounded-2xl shadow-lg flex items-center justify-center gap-2 uppercase tracking-wide text-sm transition active:scale-95"
        >
          <RotateCcw size={16} /> Retour à l'accueil
        </button>
      </div>
    </div>
  );
}
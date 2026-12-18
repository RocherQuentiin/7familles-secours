import { useState, useMemo } from 'react';
import { X, BookOpen, HelpCircle, Info, Search } from 'lucide-react';
import type { Card } from '../types';

interface InfoModalProps {
  initialTab: 'rules' | 'help' | 'about';
  onClose: () => void;
  allCards: Card[];
}

export function InfoModal({ initialTab, onClose, allCards }: InfoModalProps) {
  const [tab, setTab] = useState<'rules' | 'help' | 'about'>(initialTab);
  const [search, setSearch] = useState('');

  // Symptômes uniques triés et regroupés par initiale (Index A-Z)
  const groupedSymptoms = useMemo(() => {
    const unique = Array.from(new Set(allCards.map((c) => c.title))).sort((a, b) =>
      a.localeCompare(b, 'fr')
    );
    const filtered = unique.filter((s) =>
      s.toLowerCase().includes(search.trim().toLowerCase())
    );

    const groups: Record<string, string[]> = {};
    for (const symptom of filtered) {
      const letter = symptom[0].toUpperCase();
      if (!groups[letter]) groups[letter] = [];
      groups[letter].push(symptom);
    }
    return { groups, total: filtered.length };
  }, [allCards, search]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[85dvh] bg-white text-sss-navy-dark rounded-3xl shadow-2xl flex flex-col overflow-hidden border-t-4 border-sss-gold"
      >
        {/* Header + Onglets */}
        <div className="bg-sss-navy text-white px-4 pt-3 pb-2.5 flex items-center justify-between">
          <div className="flex gap-1.5">
            <button
              onClick={() => setTab('rules')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 transition ${
                tab === 'rules' ? 'bg-sss-gold text-sss-navy-dark' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <HelpCircle size={13} /> Règles
            </button>
            <button
              onClick={() => setTab('help')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 transition ${
                tab === 'help' ? 'bg-sss-gold text-sss-navy-dark' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <BookOpen size={13} /> Aide
            </button>
            <button
              onClick={() => setTab('about')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 transition ${
                tab === 'about' ? 'bg-sss-gold text-sss-navy-dark' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <Info size={13} /> À propos
            </button>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 transition"
          >
            <X size={16} />
          </button>
        </div>

        {/* Contenu scrollable */}
        <div className="p-4 overflow-y-auto space-y-4 text-sm leading-relaxed">
          {tab === 'rules' && (
            <div className="space-y-3">
              <div>
                <h4 className="font-black text-sss-navy uppercase text-xs">Matériel et but</h4>
                <p className="text-slate-700">
                  49 cartes, 7 familles de 7. De 2 à 6 joueurs. Réunir le plus de familles complètes.
                </p>
              </div>
              <div>
                <h4 className="font-black text-sss-navy uppercase text-xs">Préparation</h4>
                <p className="text-slate-700">
                  Mélanger et distribuer 7 cartes par joueur. Poser les autres, face cachée, en pioche.
                </p>
              </div>
              <div>
                <h4 className="font-black text-sss-navy uppercase text-xs">Début de partie</h4>
                <p className="text-slate-700">
                  Le plus jeune commence. On joue dans le sens des aiguilles d'une montre.
                </p>
              </div>
              <div>
                <h4 className="font-black text-sss-navy uppercase text-xs">Demander une carte</h4>
                <p className="text-slate-700">
                  À son tour, demander à un joueur une carte précise. Il faut déjà posséder au moins une carte de cette famille.
                </p>
              </div>
              <div>
                <h4 className="font-black text-sss-navy uppercase text-xs">Si la carte est présente</h4>
                <p className="text-slate-700">
                  L'autre joueur la donne. On peut alors demander une nouvelle carte.
                </p>
              </div>
              <div className="p-3 bg-sss-surface rounded-xl border-l-4 border-sss-gold">
                <h4 className="font-black text-sss-navy uppercase text-xs">Sinon... (et bonne pioche !)</h4>
                <p className="text-slate-700">
                  Piocher une carte : le tour se termine. Si la pioche est vide, passer son tour.{' '}
                  <strong className="text-sss-navy">
                    Bonne pioche : si la carte piochée est exactement celle que tu venais de demander, tu peux rejouer immédiatement !
                  </strong>
                </p>
              </div>
              <div>
                <h4 className="font-black text-sss-navy uppercase text-xs">Les synonymes sont permis</h4>
                <p className="text-slate-700">
                  On peut nommer le symptôme avec un autre mot de sens proche.
                </p>
              </div>
              <div>
                <h4 className="font-black text-sss-navy uppercase text-xs">Fin de partie</h4>
                <p className="text-slate-700">
                  La partie s'arrête quand toutes les familles sont complètes. Le joueur qui a le plus de familles gagne !
                </p>
              </div>
            </div>
          )}

          {tab === 'help' && (
            <div className="space-y-4">
              {/* Barre de recherche sobre */}
              <div className="relative">
                <Search
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  placeholder="Rechercher un symptôme..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-9 py-2.5 bg-sss-surface border border-slate-200 rounded-xl text-xs font-medium text-sss-navy-dark placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sss-gold/60 focus:border-sss-gold transition"
                />
                {search && (
                  <button
                    onClick={() => setSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-sss-navy p-1"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <p className="text-[11px] font-semibold text-slate-500 -mt-2">
                {groupedSymptoms.total} symptôme{groupedSymptoms.total > 1 ? 's' : ''} affiché{groupedSymptoms.total > 1 ? 's' : ''}
              </p>

              {/* Index alphabétique épuré */}
              {groupedSymptoms.total === 0 ? (
                <p className="text-center text-xs text-slate-400 py-6">
                  Aucun symptôme trouvé pour « {search} ».
                </p>
              ) : (
                <div className="space-y-4">
                  {Object.entries(groupedSymptoms.groups).map(([letter, items]) => (
                    <div key={letter} className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-sss-navy/10 text-sss-navy font-black text-xs flex items-center justify-center">
                          {letter}
                        </span>
                        <div className="h-px bg-slate-100 flex-1" />
                      </div>
                      <ul className="divide-y divide-slate-100 bg-slate-50/70 rounded-xl border border-slate-100">
                        {items.map((symptom) => (
                          <li
                            key={symptom}
                            className="px-3 py-2 text-xs font-semibold text-slate-700"
                          >
                            {symptom}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'about' && (
            <div className="space-y-3 text-center">
              <img
                src="/logo-sss.png"
                alt="Sauveteurs Secouristes de la Seine"
                className="w-20 h-20 mx-auto drop-shadow"
              />
              <h3 className="font-black text-lg text-sss-navy">À chacun son symptôme !</h3>
              <ul className="text-left space-y-2 text-slate-700 text-xs">
                <li>• Jeu créé par l'<strong>Association des Sauveteurs Secouristes de la Seine</strong>.</li>
                <li>• Destiné aux secouristes <strong>PSE1 et PSE2</strong>, pour consolider et approfondir leurs connaissances.</li>
                <li>• Basé sur les <strong>Références Techniques Nationales de 2026</strong>.</li>
                <li>• Un support pédagogique pour réviser les signes, développer son raisonnement et renforcer ses réflexes.</li>
              </ul>
              <p className="p-2.5 bg-amber-50 border border-sss-gold/50 rounded-xl text-[11px] font-bold text-sss-navy">
                À utiliser comme support de révision, il ne remplace pas la formation officielle.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

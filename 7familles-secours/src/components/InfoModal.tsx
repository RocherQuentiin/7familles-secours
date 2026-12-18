import { useState, useMemo } from 'react';
import { X, HelpCircle, BookOpen, Info, Search, ShieldCheck } from 'lucide-react';
import type { Card } from '../types';

interface InfoModalProps {
  initialTab: 'rules' | 'help' | 'about';
  onClose: () => void;
  allCards: Card[];
}

export function InfoModal({ initialTab, onClose, allCards }: InfoModalProps) {
  const [activeTab, setActiveTab] = useState<'rules' | 'help' | 'about'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');

  // Index alphabétique A-Z des symptômes pour la Carte Aide
  const sortedUniqueTitles = useMemo(() => {
    const titles = Array.from(new Set(allCards.map((c) => c.title.trim())));
    const filtered = searchQuery.trim()
      ? titles.filter((t) => t.toLowerCase().includes(searchQuery.toLowerCase()))
      : titles;
    return filtered.sort((a, b) => a.localeCompare(b, 'fr'));
  }, [allCards, searchQuery]);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg max-h-[85vh] bg-white text-sss-navy-dark rounded-3xl shadow-2xl border-t-4 border-sss-gold flex flex-col overflow-hidden">
        {/* Header & Onglets */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex gap-1.5">
            <button
              onClick={() => setActiveTab('rules')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition ${
                activeTab === 'rules'
                  ? 'bg-sss-navy text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <HelpCircle size={14} /> Règles
            </button>
            <button
              onClick={() => setActiveTab('help')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition ${
                activeTab === 'help'
                  ? 'bg-sss-navy text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <BookOpen size={14} /> Aide
            </button>
            <button
              onClick={() => setActiveTab('about')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition ${
                activeTab === 'about'
                  ? 'bg-sss-navy text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Info size={14} /> À propos
            </button>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 bg-slate-100 hover:bg-slate-200 rounded-full text-slate-600"
          >
            <X size={18} />
          </button>
        </div>

        {/* Contenu scrollable */}
        <div className="p-5 overflow-y-auto space-y-4 text-sm leading-relaxed">
          {activeTab === 'rules' && (
            <div className="space-y-3">
              <h3 className="text-lg font-black text-sss-navy">Règles du jeu</h3>
              <ul className="space-y-2.5 text-slate-700">
                <li>
                  <strong className="text-sss-navy">Matériel et but :</strong> 49 cartes, 7 familles de 7. De 2 à 6 joueurs. Réunir le plus de familles complètes.
                </li>
                <li>
                  <strong className="text-sss-navy">Préparation :</strong> Mélanger et distribuer 7 cartes par joueur. Poser les autres, face cachée, en pioche.
                </li>
                <li>
                  <strong className="text-sss-navy">Début de partie :</strong> Le plus jeune commence (en ligne, selon l'ordre d'arrivée). On joue dans le sens des aiguilles d'une montre.
                </li>
                <li>
                  <strong className="text-sss-navy">Demander une carte :</strong> À son tour, demander à un joueur une carte précise. Il faut déjà posséder une carte de cette famille.
                </li>
                <li>
                  <strong className="text-sss-navy">Si la carte est présente :</strong> L'autre joueur la donne. On peut alors demander une nouvelle carte.
                </li>
                <li>
                  <strong className="text-sss-navy">Sinon… (et Bonne pioche) :</strong> Piocher une carte. Si c'est exactement la carte demandée (<em>Bonne pioche !</em>), vous rejouez. Sinon, le tour se termine. Si la pioche est vide, passer son tour.
                </li>
                <li>
                  <strong className="text-sss-navy">Les synonymes sont permis :</strong> On peut nommer le symptôme avec un autre mot de sens proche (en mode Expert).
                </li>
                <li>
                  <strong className="text-sss-navy">Fin de partie :</strong> La partie s'arrête quand toutes les familles sont complètes. Le joueur qui a le plus de familles gagne !
                </li>
              </ul>
            </div>
          )}

          {activeTab === 'help' && (
            <div className="space-y-3">
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher un symptôme (A-Z)..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-sss-gold"
                />
              </div>
              <p className="text-xs font-bold text-slate-500">
                {sortedUniqueTitles.length} symptôme{sortedUniqueTitles.length > 1 ? 's' : ''} affiché{sortedUniqueTitles.length > 1 ? 's' : ''}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {sortedUniqueTitles.map((title) => (
                  <span
                    key={title}
                    className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-sss-navy-dark"
                  >
                    {title}
                  </span>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'about' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-black text-sss-navy mb-2">Pourquoi ce jeu ?</h3>
                <ul className="space-y-2 text-slate-700">
                  <li>Jeu créé par l'<strong>Association des Sauveteurs Secouristes de la Seine</strong>.</li>
                  <li>Destiné aux secouristes <strong>PSE1 et PSE2</strong>, pour consolider et approfondir leurs connaissances.</li>
                  <li>Basé sur les <strong>Références Techniques Nationales de 2026</strong>.</li>
                  <li>Un support pédagogique pour réviser les signes, développer son raisonnement et renforcer ses réflexes face aux différentes situations d'intervention.</li>
                </ul>
                <p className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs font-bold text-amber-900 text-center">
                  À utiliser comme support de révision, il ne remplace pas la formation officielle.
                </p>
              </div>

              {/* Bloc Confidentialité & Données */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                <h4 className="text-xs font-black uppercase text-sss-navy flex items-center gap-1.5">
                  <ShieldCheck size={15} className="text-emerald-600" />
                  Confidentialité & données
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
                  <li>
                    Le prénom ou pseudo saisi sert uniquement à identifier les joueurs dans la salle et est <strong>supprimé automatiquement après 14 jours</strong>.
                  </li>
                  <li>
                    Des statistiques de jeu <strong>strictement anonymes</strong> (nombre de parties, réussites et erreurs sur les signes en mode QCM) sont conservées à des fins pédagogiques pour améliorer la formation des secouristes.
                  </li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
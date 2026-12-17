import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { Lock } from 'lucide-react';

export function Admin({ onBack }: { onBack: () => void }) {
  const [status, setStatus] = useState<string>('');
  const [pin, setPin] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(false);

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    const expectedCode = import.meta.env.VITE_ADMIN_CODE;
    if (pin === expectedCode) {
      setIsUnlocked(true);
    } else {
      alert('Code incorrect !');
      setPin('');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const json = JSON.parse(text);

      const familiesToUpsert = json.families.map((f: any) => ({
        id: f.id,
        name: f.name,
        color: f.color || '#3b82f6',
      }));

      const cardsToUpsert = json.families.flatMap((f: any) =>
        f.cards.map((c: any) => ({
          id: c.id,
          family_id: f.id,
          title: c.title,
          synonyms: c.synonyms || [],
          image_url: c.image || null,
          hint: c.hint || null,
        }))
      );

      const { error: famErr } = await supabase.from('families').upsert(familiesToUpsert);
      if (famErr) throw famErr;

      const { error: cardErr } = await supabase.from('cards').upsert(cardsToUpsert);
      if (cardErr) throw cardErr;

      setStatus(`Succès : ${familiesToUpsert.length} familles et ${cardsToUpsert.length} cartes importées.`);
    } catch (err: any) {
      setStatus(`Erreur : ${err.message}`);
    }
  };

  // Écran de verrouillage
  if (!isUnlocked) {
    return (
      <form onSubmit={handleUnlock} className="max-w-md mx-auto p-6 bg-white rounded-2xl shadow-lg space-y-4">
        <div className="flex items-center justify-center gap-2 text-gray-800">
          <Lock size={22} className="text-blue-600" />
          <h2 className="text-xl font-bold">Accès Administration</h2>
        </div>
        <input
          type="password"
          placeholder="Entre le code admin"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          className="w-full p-3 border rounded-xl text-center tracking-widest"
          autoFocus
        />
        <button type="submit" className="w-full py-2.5 bg-blue-600 text-white font-bold rounded-xl">
          Déverrouiller
        </button>
        <button type="button" onClick={onBack} className="w-full py-2 border rounded-xl text-gray-700">
          Retour à l'accueil
        </button>
      </form>
    );
  }

  // Écran d'import une fois déverrouillé
  return (
    <div className="max-w-md mx-auto p-6 bg-white rounded-2xl shadow-lg space-y-4">
      <h2 className="text-xl font-bold">Administration des cartes</h2>
      <p className="text-sm text-gray-600">
        Importe ton fichier <code>.json</code> pour créer ou mettre à jour les familles et les signes.
      </p>
      <input
        type="file"
        accept=".json"
        onChange={handleFileUpload}
        className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-blue-50 file:text-blue-700"
      />
      {status && <p className="p-3 bg-gray-100 rounded-lg text-sm font-medium">{status}</p>}
      <button onClick={onBack} className="w-full py-2 border rounded-lg text-gray-700">
        Retour à l'accueil
      </button>
    </div>
  );
}
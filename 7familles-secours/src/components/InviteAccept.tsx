import { useState } from 'react';
import { supabase } from '../lib/supabase';

interface InviteAcceptProps {
  token: string;
  onSuccess: () => void;
  onCancel: () => void;
}

export function InviteAccept({ token, onSuccess, onCancel }: InviteAcceptProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError('8 caractères minimum.');
      return;
    }
    if (password !== confirm) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }

    const baseUrl = import.meta.env.VITE_SUPABASE_URL;
    const anonKey =
      import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

    if (!baseUrl || !anonKey) {
      setError('Configuration Supabase manquante.');
      return;
    }

    setLoading(true);
    try {
      const functionsUrl = `${baseUrl.replace(/\/+$/, '')}/functions/v1/invites/accept`;
      const res = await fetch(functionsUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: anonKey,
        },
        body: JSON.stringify({
          token,
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Invitation invalide ou expirée.');
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (signInError) {
        throw new Error(signInError.message);
      }

      window.history.replaceState({}, '', window.location.pathname + window.location.search);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="max-w-md mx-auto p-6 bg-white rounded-3xl shadow-2xl border-t-4 border-sss-gold space-y-4"
    >
      <h2 className="text-xl font-black text-sss-navy text-center">Activer mon compte</h2>
      <p className="text-xs text-slate-500 text-center">
        Définis ton adresse e-mail et ton mot de passe pour valider ton invitation.
      </p>

      <input
        type="email"
        required
        placeholder="Adresse e-mail"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="w-full p-3 border border-slate-300 rounded-xl text-sm"
      />
      <input
        type="password"
        required
        placeholder="Mot de passe (8 caractères min.)"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="w-full p-3 border border-slate-300 rounded-xl text-sm"
      />
      <input
        type="password"
        required
        placeholder="Confirmer le mot de passe"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        className="w-full p-3 border border-slate-300 rounded-xl text-sm"
      />

      {error && (
        <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-center">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full py-3 bg-sss-gold hover:bg-sss-gold-hover text-sss-navy-dark font-black rounded-xl text-xs uppercase tracking-wide disabled:opacity-50"
      >
        {loading ? 'Activation...' : 'Créer mon mot de passe'}
      </button>

      <button
        type="button"
        onClick={onCancel}
        className="w-full py-2 border border-slate-200 rounded-xl text-slate-600 text-xs font-semibold"
      >
        Annuler
      </button>
    </form>
  );
}
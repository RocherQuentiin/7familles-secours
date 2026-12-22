import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import type { UserRole } from '../lib/audit';
import { Lock } from 'lucide-react';

interface StaffLoginProps {
  onSuccess: (role: UserRole) => void;
  onBack: () => void;
}

export function StaffLogin({ onSuccess, onBack }: StaffLoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  // Restaure automatiquement la session si déjà connecté
  useEffect(() => {
    const checkSession = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (session?.user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', session.user.id)
          .maybeSingle();

        if (profile?.role && ['trainer', 'admin', 'dev'].includes(profile.role)) {
          onSuccess(profile.role as UserRole);
          return;
        }
      }
      setCheckingSession(false);
    };

    checkSession();
  }, [onSuccess]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error || !data.user) {
      setAuthError('Email ou mot de passe incorrect.');
      setAuthLoading(false);
      return;
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', data.user.id)
      .maybeSingle();

    if (!profile?.role || !['trainer', 'admin', 'dev'].includes(profile.role)) {
      await supabase.auth.signOut();
      setAuthError("Ce compte n'a pas les droits d'accès à l'espace staff.");
      setAuthLoading(false);
      return;
    }

    onSuccess(profile.role as UserRole);
    setAuthLoading(false);
  };

  if (checkingSession) {
    return (
      <div className="max-w-md mx-auto p-6 bg-white rounded-3xl shadow-2xl border-t-4 border-sss-gold text-center text-sm text-slate-500">
        Vérification de la session...
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="max-w-md mx-auto p-6 bg-white rounded-3xl shadow-2xl border-t-4 border-sss-gold space-y-4"
    >
      <div className="flex items-center justify-center gap-2 text-sss-navy">
        <Lock size={22} className="text-sss-gold" />
        <h2 className="text-xl font-black">Espace Staff</h2>
      </div>
      <p className="text-xs text-slate-500 text-center">
        Connecte-toi avec ton compte formateur, administrateur ou développeur.
      </p>

      <input
        type="email"
        placeholder="Email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
        className="w-full p-3 bg-sss-surface border border-slate-300 rounded-xl text-sm text-sss-navy-dark focus:outline-none focus:ring-2 focus:ring-sss-gold"
      />
      <input
        type="password"
        placeholder="Mot de passe"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
        className="w-full p-3 bg-sss-surface border border-slate-300 rounded-xl text-sm text-sss-navy-dark focus:outline-none focus:ring-2 focus:ring-sss-gold"
      />

      {authError && (
        <p className="text-xs font-bold text-sss-red bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-center">
          {authError}
        </p>
      )}

      <button
        type="submit"
        disabled={authLoading}
        className="w-full py-3 bg-sss-navy hover:bg-sss-navy-dark text-white font-black rounded-xl shadow transition uppercase text-xs tracking-wide disabled:opacity-50"
      >
        {authLoading ? 'Connexion...' : 'Se connecter'}
      </button>

      <button
        type="button"
        onClick={onBack}
        className="w-full py-2 border border-slate-200 rounded-xl text-slate-600 text-xs font-semibold hover:bg-slate-50"
      >
        Retour à l'accueil
      </button>
    </form>
  );
}
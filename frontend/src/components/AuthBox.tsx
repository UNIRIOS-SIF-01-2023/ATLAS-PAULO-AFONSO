import { useState, type MouseEvent } from 'react';
import type { Theme } from '../constants';
import { useGlassGlow } from '../hooks/useGlassGlow';
import { AuthMapBackdrop } from './AuthMapBackdrop';
import { Icon } from './Icon';
import { SegmentedControl } from './SegmentedControl';

export type AuthUser = { id: number; nome: string; email: string };

type LoginResposta = { access_token: string; token_type: string; user: AuthUser };

type Props = {
  apiUrl: string;
  user: AuthUser | null;
  onAuth: (token: string, user: AuthUser) => void;
  onLogout: () => void;
};

const MODO_OPTIONS = [
  { value: 'login', label: 'Entrar' },
  { value: 'cadastro', label: 'Cadastrar' },
] as const;

async function postAuth(apiUrl: string, rota: 'login' | 'cadastro', body: { nome?: string; email: string; senha: string }): Promise<LoginResposta> {
  const response = await fetch(`${apiUrl}/api/auth/${rota}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  // O Pydantic pode devolver string ou lista em `detail`.
  if (!response.ok) {
    const detail = Array.isArray(data.detail) ? data.detail[0]?.msg : data.detail;
    throw new Error(detail ?? `HTTP ${response.status}`);
  }
  return data as LoginResposta;
}

const MENSAGENS: Record<string, string> = {
  'e-mail já cadastrado': 'Esse e-mail já tem cadastro. Tente entrar.',
  'e-mail ou senha inválidos': 'E-mail ou senha inválidos.',
};

export function AuthBox({ apiUrl, user, onAuth, onLogout }: Props) {
  const [modo, setModo] = useState<'login' | 'cadastro'>('login');
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  if (user) {
    const initial = (user.nome?.trim() || user.email?.trim() || 'U').charAt(0).toUpperCase();
    return (
      <div className="auth auth-account-card" aria-label="Conta">
        <span className="auth-avatar" aria-hidden="true">{initial}</span>
        <div className="auth-user-meta">
          <strong>{user.nome}</strong>
          <span>{user.email}</span>
        </div>
        <button type="button" className="auth-logout-btn" onClick={onLogout}>
          <Icon name="logout" size={14} />
          Sair
        </button>
      </div>
    );
  }

  async function enviar(event: React.FormEvent) {
    event.preventDefault();
    setCarregando(true);
    setErro(null);
    try {
      const body = modo === 'cadastro' ? { nome, email, senha } : { email, senha };
      const resposta = await postAuth(apiUrl, modo, body);
      onAuth(resposta.access_token, resposta.user);
    } catch (e) {
      const mensagem = e instanceof Error ? e.message : 'Não foi possível agora.';
      setErro(MENSAGENS[mensagem] ?? mensagem);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="auth" aria-label={modo === 'login' ? 'Entrar' : 'Criar conta'}>
      <SegmentedControl
        ariaLabel="Entrar ou criar conta"
        options={MODO_OPTIONS}
        value={modo}
        onChange={(m) => { setModo(m); setErro(null); }}
      />
      <form className="auth-form" onSubmit={enviar}>
        <div className={`collapsible${modo === 'cadastro' ? ' open' : ''}`} aria-hidden={modo !== 'cadastro'}>
          <div className="collapsible-inner">
            <div className="input-well">
              <Icon name="user" size={16} className="input-well-icon" />
              <input
                type="text"
                placeholder="Nome"
                aria-label="Nome"
                autoComplete="name"
                tabIndex={modo === 'cadastro' ? 0 : -1}
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                required={modo === 'cadastro'}
                minLength={modo === 'cadastro' ? 2 : undefined}
                maxLength={100}
              />
            </div>
          </div>
        </div>
        <div className="input-well">
          <Icon name="mail" size={16} className="input-well-icon" />
          <input
            type="email"
            placeholder="E-mail"
            aria-label="E-mail"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="input-well">
          <Icon name="lock" size={16} className="input-well-icon" />
          <input
            type={mostrarSenha ? 'text' : 'password'}
            placeholder="Senha"
            aria-label="Senha"
            autoComplete={modo === 'cadastro' ? 'new-password' : 'current-password'}
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            required
            minLength={modo === 'cadastro' ? 6 : 1}
          />
          <button
            type="button"
            className="icon-button tiny"
            aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
            onClick={() => setMostrarSenha((v) => !v)}
          >
            <Icon name={mostrarSenha ? 'eyeOff' : 'eye'} size={13} />
          </button>
        </div>
        {erro && (
          <p className="auth-erro" role="alert">
            <Icon name="alert" size={15} />
            <span>{erro}</span>
          </p>
        )}
        <button type="submit" className="glass-button primary auth-enviar" disabled={carregando}>
          {carregando && <span className="spinner" aria-hidden="true" />}
          <span>{carregando ? 'Aguarde…' : modo === 'login' ? 'Entrar' : 'Criar conta'}</span>
        </button>
      </form>
    </div>
  );
}

/** Tela cheia e sem saída: sem JWT válido exibe apenas o mapa base em órbita desfocada, sem dados do Atlas. */
export function AuthScreen({ apiUrl, onAuth, theme, onToggleTheme }: {
  apiUrl: string;
  onAuth: Props['onAuth'];
  theme: Theme;
  onToggleTheme: (event?: MouseEvent<HTMLElement>) => void;
}) {
  const cardGlow = useGlassGlow<HTMLDivElement>();

  return (
    <div className="auth-screen">
      <AuthMapBackdrop theme={theme} />
      <div className="auth-card glass glass-elevated" {...cardGlow}>
        <button
          type="button"
          className="icon-button auth-theme"
          aria-label={theme === 'light' ? 'Mudar para tema escuro' : 'Mudar para tema claro'}
          title={theme === 'light' ? 'Mudar para tema escuro' : 'Mudar para tema claro'}
          onClick={onToggleTheme}
        >
          <Icon name={theme === 'light' ? 'moon' : 'sun'} size={16} />
        </button>
        <header className="brand">
          <span className="brand-mark"><Icon name="building" size={22} /></span>
          <div className="brand-title-wrap">
            <h1>Atlas Urbano</h1>
            <p>Paulo Afonso · BA</p>
          </div>
        </header>
        <p className="muted">Entre ou crie sua conta para ver o mapa.</p>
        <AuthBox apiUrl={apiUrl} user={null} onAuth={onAuth} onLogout={() => {}} />
      </div>
    </div>
  );
}

import { useState, type FormEvent } from "react";
import { Truck } from "./Brand";
import { signIn, type SignInResult } from "./auth";

const PRECOS = [
  { nome: "Cotação rede econômica", valor: "0,01" },
  { nome: "Cotação rede expressa", valor: "0,03" },
  { nome: "Histórico de pontualidade", valor: "0,02" },
];

export function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [challenge, setChallenge] = useState<Extract<SignInResult, { kind: "newPassword" }>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      if (challenge) {
        await challenge.complete(newPassword);
        onDone();
        return;
      }
      const result = await signIn(email.trim(), password);
      if (result.kind === "ok") onDone();
      else setChallenge(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível entrar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <aside className="auth-brand">
        <div className="brand-name">
          <Truck className="brand-truck" />
          <span>Agente de Frete</span>
        </div>
        <div className="brand-copy">
          <h1>Compara transportadoras e paga só pelo dado que muda a decisão.</h1>
          <p>Cada consulta ao vendedor custa centavos de USDC de teste. O agente respeita o teto que você define e mostra tudo o que gastou.</p>
        </div>
        <div className="road" aria-hidden="true">
          <Truck className="road-truck" />
        </div>
        <ul className="price-list">
          {PRECOS.map((p) => (
            <li key={p.nome}>
              <span>{p.nome}</span>
              <strong>{p.valor} USDC</strong>
            </li>
          ))}
        </ul>
      </aside>

      <section className="auth-form">
        <form onSubmit={submit}>
          <h2>Entrar</h2>
          <p className="muted">Acesso somente por convite. O cadastro público está desativado.</p>

          {!challenge ? (
            <>
              <label>
                E-mail
                <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label>
                Senha
                <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              </label>
            </>
          ) : (
            <>
              <p>Primeiro acesso: defina a sua senha definitiva (mínimo 12 caracteres, com maiúscula, minúscula e número).</p>
              <label>
                Nova senha
                <input type="password" autoComplete="new-password" required minLength={12} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              </label>
            </>
          )}

          {error && <p className="error" role="alert">{error}</p>}
          <button type="submit" disabled={busy}>{busy ? "Entrando…" : challenge ? "Definir senha e entrar" : "Entrar"}</button>
        </form>
      </section>
    </main>
  );
}

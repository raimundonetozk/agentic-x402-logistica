import { useState, type FormEvent } from "react";
import { signIn, type SignInResult } from "./auth";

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
    <main className="center">
      <form className="card login" onSubmit={submit}>
        <h1>Agente de Frete x402</h1>
        <p className="muted">Acesso somente por convite. Cadastro público desativado.</p>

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
        <button type="submit" disabled={busy}>{busy ? "Aguarde…" : challenge ? "Definir senha e entrar" : "Entrar"}</button>
      </form>
    </main>
  );
}

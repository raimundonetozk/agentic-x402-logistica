import { useEffect, useState } from "react";
import { Api } from "./api";
import { currentEmail, initAuth, signOut } from "./auth";
import { loadConfig, type AppConfig } from "./config";
import { Login } from "./Login";
import { Dashboard } from "./Dashboard";

export function App() {
  const [cfg, setCfg] = useState<AppConfig>();
  const [email, setEmail] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    loadConfig()
      .then(async (c) => {
        initAuth(c);
        setCfg(c);
        setEmail(await currentEmail());
        setReady(true);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <main className="center"><p className="error">{error}</p></main>;
  if (!ready || !cfg) return <main className="center"><p className="muted">Carregando…</p></main>;

  if (!email) return <Login onDone={async () => setEmail(await currentEmail())} />;

  return (
    <Dashboard
      api={new Api(cfg)}
      email={email}
      sellerUrl={cfg.sellerUrl}
      onSignOut={() => {
        signOut();
        setEmail(null);
      }}
    />
  );
}

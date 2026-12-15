import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from "react";
import type { Api, BuyerConfig, LedgerRow, TaskView } from "./api";
import { Truck } from "./Brand";

const EXAMPLES: Array<{ titulo: string; texto: string }> = [
  {
    titulo: "Compra útil",
    texto:
      "Preciso entregar uma carga de 10 kg (0,05 m³) de Campina Grande para Recife até sexta-feira (11/12/2026) às 12h. A carga fica pronta quinta-feira (10/12/2026) às 14h. Aceito pagar até R$ 10 a mais por uma transportadora com melhor histórico.",
  },
  {
    titulo: "Prazo folgado",
    texto:
      "Preciso entregar uma carga de 10 kg (0,05 m³) de Campina Grande para Recife até quinta-feira (17/12/2026) às 12h. A carga fica pronta quinta-feira (10/12/2026) às 14h. Não aceito pagar a mais: quero o menor frete.",
  },
  {
    titulo: "Dados gratuitos bastam",
    texto:
      "Preciso enviar uma carga de 10 kg (0,05 m³) de Campina Grande para Cuiabá hoje, com entrega em até 6 horas. Aceito pagar até R$ 10 a mais por uma transportadora com melhor histórico.",
  },
];

const OFFER_LABEL: Record<string, string> = {
  "rede-economica": "Rede econômica",
  "rede-expressa": "Rede expressa",
  pontualidade: "Pontualidade",
};
const STATUS_LABEL: Record<string, string> = {
  reserved: "reservado",
  confirmed: "pago",
  released: "devolvido",
  blocked: "bloqueado",
};
const EXPLORER = "https://sepolia.basescan.org/tx/";

export function Dashboard({ api, email, sellerUrl, onSignOut }: { api: Api; email: string; sellerUrl: string; onSignOut: () => void }) {
  const [info, setInfo] = useState<BuyerConfig>();
  const [message, setMessage] = useState(EXAMPLES[0]!.texto);
  const [budget, setBudget] = useState("");
  const [tasks, setTasks] = useState<TaskView[]>([]);
  const [selected, setSelected] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const refresh = useCallback(async () => {
    try {
      const list = await api.listTasks();
      setTasks(list);
      setSelected((cur) => cur ?? list[0]?.taskId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao carregar tarefas.");
    }
  }, [api]);

  useEffect(() => {
    api.config().then(setInfo).catch((e: Error) => setError(e.message));
    void refresh();
  }, [api, refresh]);

  // Enquanto houver tarefa em execução, atualiza a cada 2 s.
  const running = tasks.some((t) => t.status === "running");
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => void refresh(), 2000);
    return () => clearInterval(id);
  }, [running, refresh]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const { taskId } = await api.createTask(message, budget.trim() === "" ? undefined : budget.trim());
      setSelected(taskId);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao criar a tarefa.");
    } finally {
      setBusy(false);
    }
  }

  const task = tasks.find((t) => t.taskId === selected);

  return (
    <>
      <header className="top">
        <div className="top-bar">
          <span className="brand-name">
            <Truck className="brand-truck" />
            <span>Agente de Frete x402</span>
          </span>
          <span className="net-note grow">
            <span className="net-badge">Rede de teste</span>
            <span className="muted small">Base Sepolia, USDC sem valor real e dados fictícios</span>
          </span>
          <span className="muted small who">{email}</span>
          <button className="ghost" onClick={onSignOut}>Sair</button>
        </div>
        <div className="ridges" aria-hidden="true" />
      </header>

      <main className="grid">
        <section className="panel order">
          <h2>Novo pedido</h2>
          <div className="chips">
            {EXAMPLES.map((ex) => (
              <button key={ex.titulo} type="button" className="chip" onClick={() => setMessage(ex.texto)}>{ex.titulo}</button>
            ))}
          </div>
          <form onSubmit={submit}>
            <label>
              Pedido
              <textarea rows={6} required maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} />
            </label>

            <details>
              <summary>Opções avançadas</summary>
              <label>
                Teto de gasto por tarefa (USDC de teste)
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  placeholder={info ? `padrão ${info.defaultBudgetUsdc}` : "padrão"}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                />
              </label>
              <p className="muted small">
                Definido aqui, fora do chat, e validado pelo servidor{info ? ` (máximo ${info.maxBudgetUsdc})` : ""}. Zero desativa compras.
                Nada escrito no pedido consegue alterar este valor.
              </p>
            </details>

            {error && <p className="error" role="alert">{error}</p>}
            <button type="submit" disabled={busy}>{busy ? "Enviando…" : "Enviar pedido"}</button>
          </form>
          <p className="muted small">Ofertas gratuitas do vendedor: <a href={`${sellerUrl}/ofertas`} target="_blank" rel="noreferrer">/ofertas</a></p>
        </section>

        <section className="panel task">
          <h2>Andamento da tarefa</h2>
          {tasks.length > 1 && (
            <select value={selected} onChange={(e) => setSelected(e.target.value)} aria-label="Escolher tarefa">
              {tasks.map((t) => (
                <option key={t.taskId} value={t.taskId}>{new Date(t.createdAt).toLocaleString("pt-BR")} · {t.status}</option>
              ))}
            </select>
          )}
          {!task ? (
            <div className="empty">
              <Truck className="empty-truck" />
              <p>Nenhuma tarefa ainda.</p>
              <p className="muted small">Escolha um exemplo ao lado e envie o pedido. As compras, o gasto e a decisão do agente aparecem aqui.</p>
            </div>
          ) : (
            <TaskDetail task={task} />
          )}
        </section>
      </main>
    </>
  );
}

/** Posição (em % do teto) de cada compra confirmada, na ordem em que aconteceram. */
function stops(ledger: LedgerRow[], budget: number): number[] {
  if (budget <= 0) return [];
  let acc = 0;
  return ledger
    .filter((l) => l.status === "confirmed")
    .map((l) => {
      acc += Number(l.amountUsdc);
      return Math.min(100, (acc / budget) * 100);
    });
}

function RouteMeter({ task }: { task: TaskView }) {
  const budget = Number(task.budgetUsdc);
  const spent = Number(task.spentUsdc);
  const pct = budget > 0 ? Math.min(100, (spent / budget) * 100) : 0;
  return (
    <div className="meter" style={{ "--p": pct } as CSSProperties}>
      <div className="meter-head">
        <span>
          Gasto <strong>{task.spentUsdc}</strong> USDC
        </span>
        <span className="muted">{budget > 0 ? `teto ${task.budgetUsdc}` : "compras desativadas (teto 0)"}</span>
      </div>
      <div className="meter-road" role="progressbar" aria-label="Gasto em relação ao teto" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <Truck className="meter-truck" />
        <div className="meter-track">
          <div className="meter-fill" />
          {stops(task.ledger, budget).map((at, i) => (
            <span key={i} className="meter-stop" style={{ left: `${at}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}

function TaskDetail({ task }: { task: TaskView }) {
  return (
    <div className="stack">
      <div className="row">
        <span className={`badge ${task.status}`}>{task.status === "running" ? "em execução…" : task.status === "completed" ? "concluída" : "falhou"}</span>
        <span className="muted small">pedido {task.taskId.slice(0, 8)}</span>
      </div>

      <RouteMeter task={task} />

      {task.decision && (
        <div className="decision">
          <span className="muted small">Decisão do agente</span>
          <strong className="carrier">{task.decision.transportadora ?? "Nenhuma transportadora atende ao pedido"}</strong>
          {task.decision.precoBRL !== null && <span className="price">R$ {task.decision.precoBRL.toFixed(2)}</span>}
          {task.decision.entregaPrevista && <div className="muted small">Entrega prevista: {new Date(task.decision.entregaPrevista).toLocaleString("pt-BR")}</div>}
        </div>
      )}
      {task.answer && <p className="answer">{task.answer}</p>}
      {task.error && <p className="error">{task.error}</p>}

      {task.ledger.length > 0 && (
        <>
          <h3>Compras e bloqueios</h3>
          <table>
            <thead><tr><th>Oferta</th><th>USDC</th><th>Situação</th></tr></thead>
            <tbody>
              {task.ledger.map((l) => (
                <tr key={l.id}>
                  <td>{OFFER_LABEL[l.offerId] ?? l.offerId}</td>
                  <td>{l.amountUsdc}</td>
                  <td>
                    <span className={`pill ${l.status}`}>{STATUS_LABEL[l.status]}</span>
                    {l.txHash && <> <a href={`${EXPLORER}${l.txHash}`} target="_blank" rel="noreferrer">tx</a></>}
                    {l.code && <div className="muted small">{l.code}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h3>Passo a passo do agente</h3>
      <ol className="timeline">
        {task.events.map((ev, i) => (
          <li key={i} className={ev.type}>
            <time>{new Date(ev.at).toLocaleTimeString("pt-BR")}</time> {ev.message}
          </li>
        ))}
      </ol>
      {task.usage && <p className="muted small">Inferência: {task.usage.inputTokens} tokens de entrada · {task.usage.outputTokens} de saída</p>}
    </div>
  );
}

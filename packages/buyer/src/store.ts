import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import type { TaskRecord } from "./types.js";

export interface TaskStore {
  create(task: TaskRecord): Promise<void>;
  get(taskId: string): Promise<TaskRecord | undefined>;
  update(taskId: string, patch: Partial<Omit<TaskRecord, "taskId" | "ownerSub">>): Promise<void>;
  listByOwner(ownerSub: string, limit?: number): Promise<TaskRecord[]>;
}

export class InMemoryTaskStore implements TaskStore {
  private readonly items = new Map<string, TaskRecord>();

  async create(task: TaskRecord) {
    this.items.set(task.taskId, structuredClone(task));
  }
  async get(taskId: string) {
    const item = this.items.get(taskId);
    return item ? structuredClone(item) : undefined;
  }
  async update(taskId: string, patch: Partial<TaskRecord>) {
    const item = this.items.get(taskId);
    if (!item) throw new Error(`Tarefa não encontrada: ${taskId}`);
    this.items.set(taskId, { ...item, ...structuredClone(patch), updatedAt: new Date().toISOString() });
  }
  async listByOwner(ownerSub: string, limit = 20) {
    return [...this.items.values()]
      .filter((t) => t.ownerSub === ownerSub)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map((t) => structuredClone(t));
  }
  get size() {
    return this.items.size;
  }
}

/** Tabela: chave taskId; índice "byOwner" (ownerSub, createdAt) para listar as tarefas de cada usuário. */
export class DynamoTaskStore implements TaskStore {
  private readonly doc: DynamoDBDocumentClient;

  constructor(
    private readonly table: string,
    client: DynamoDBClient = new DynamoDBClient({}),
  ) {
    this.doc = DynamoDBDocumentClient.from(client, { marshallOptions: { removeUndefinedValues: true } });
  }

  async create(task: TaskRecord) {
    await this.doc.send(new PutCommand({ TableName: this.table, Item: task, ConditionExpression: "attribute_not_exists(taskId)" }));
  }

  async get(taskId: string) {
    const out = await this.doc.send(new GetCommand({ TableName: this.table, Key: { taskId } }));
    return out.Item as TaskRecord | undefined;
  }

  async update(taskId: string, patch: Partial<TaskRecord>) {
    const entries = Object.entries({ ...patch, updatedAt: new Date().toISOString() }).filter(([, v]) => v !== undefined);
    const names: Record<string, string> = {};
    const values: Record<string, unknown> = {};
    const sets = entries.map(([key, value], i) => {
      names[`#k${i}`] = key;
      values[`:v${i}`] = value;
      return `#k${i} = :v${i}`;
    });
    await this.doc.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { taskId },
        UpdateExpression: `SET ${sets.join(", ")}`,
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        ConditionExpression: "attribute_exists(taskId)",
      }),
    );
  }

  async listByOwner(ownerSub: string, limit = 20) {
    const out = await this.doc.send(
      new QueryCommand({
        TableName: this.table,
        IndexName: "byOwner",
        KeyConditionExpression: "ownerSub = :o",
        ExpressionAttributeValues: { ":o": ownerSub },
        ScanIndexForward: false,
        Limit: limit,
      }),
    );
    return (out.Items ?? []) as TaskRecord[];
  }
}

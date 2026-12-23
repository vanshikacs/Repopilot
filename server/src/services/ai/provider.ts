export interface CompletionRequest {
  system: string;
  user: string;
  maxTokens: number;
  /** Ask the provider for a JSON object response when supported. */
  json: boolean;
  signal?: AbortSignal;
}

export interface CompletionResult {
  text: string;
  model: string;
  latencyMs: number;
  usage?: { promptTokens?: number; completionTokens?: number };
}

/** Provider-agnostic AI interface so the workflow can be tested with a mock and the vendor swapped later. */
export interface AIProvider {
  readonly name: string;
  readonly model: string | null;
  /** False when credentials or model name are missing. Calls then fail with AI_NOT_CONFIGURED. */
  readonly configured: boolean;
  complete(req: CompletionRequest): Promise<CompletionResult>;
  listModels?(): Promise<string[]>;
}

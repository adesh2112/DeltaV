export class IntegrationNotConfiguredError extends Error {
  code = "INTEGRATION_NOT_CONFIGURED";
  provider: string;
  instructions: string;

  constructor(provider: string, instructions: string) {
    super(`${provider} is not configured.`);
    this.provider = provider;
    this.instructions = instructions;
  }
}

export class AIProviderError extends Error {
  code:
    | "RATE_LIMIT"
    | "PROVIDER_UNAVAILABLE"
    | "INVALID_KEY"
    | "UNSUPPORTED_FREE_TASK";
  statusCode: number;

  constructor(
    message: string,
    statusCode = 502,
    code:
      | "RATE_LIMIT"
      | "PROVIDER_UNAVAILABLE"
      | "INVALID_KEY"
      | "UNSUPPORTED_FREE_TASK" = "PROVIDER_UNAVAILABLE"
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function classifyHttpError(
  provider: string,
  status: number,
  errBody: string
): AIProviderError {
  if (status === 429) {
    return new AIProviderError(
      `${provider} free-tier rate limit or quota reached (HTTP 429). Wait briefly before retrying, or enable local faster-whisper fallback.`,
      429,
      "RATE_LIMIT"
    );
  }
  if (status === 401 || status === 403) {
    return new AIProviderError(
      `${provider} rejected the configured API key (HTTP ${status}). Verify your environment configuration.`,
      401,
      "INVALID_KEY"
    );
  }
  return new AIProviderError(
    `${provider} returned HTTP ${status}: ${errBody.slice(0, 260)}`,
    502,
    "PROVIDER_UNAVAILABLE"
  );
}

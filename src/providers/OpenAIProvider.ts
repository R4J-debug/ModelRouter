import { BaseProvider } from './BaseProvider';
import { ChatCompletionRequest, ChatCompletionResponse, ChatCompletionChunk, ProviderConfig } from '../types';
import { logger } from '../utils/logger';

interface OpenAIRequest {
  model: string;
  messages: Array<{
    role: 'system' | 'user' | 'assistant';
    content: string;
  }>;
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  n?: number;
  stream?: boolean;
  stop?: string | string[];
  presence_penalty?: number;
  frequency_penalty?: number;
  user?: string;
}

interface OpenAIResponse {
  id: string;
  object: 'chat.completion';
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: 'assistant';
      content: string;
    };
    finish_reason: 'stop' | 'length' | 'content_filter' | null;
  }>;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

interface OpenAIStreamChunk {
  id: string;
  object: 'chat.completion.chunk';
  created: number;
  model: string;
  choices: Array<{
    index: number;
    delta: {
      role?: 'assistant';
      content?: string;
    };
    finish_reason: 'stop' | 'length' | 'content_filter' | null;
  }>;
}

export class OpenAIProvider extends BaseProvider {
  constructor(config: ProviderConfig) {
    super(config);
    
    // Set OpenAI-specific headers
    this.client.defaults.headers.common['Authorization'] = `Bearer ${config.apiKey}`;
    this.client.defaults.headers.common['OpenAI-Organization'] = process.env.OPENAI_ORG_ID || '';
  }

  async isHealthy(): Promise<boolean> {
    try {
      const response = await this.client.get('/v1/models', {
        timeout: 5000,
      });
      return response.status === 200;
    } catch (error) {
      logger.warn('OpenAI health check failed', {
        provider: this.name,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return false;
    }
  }

  transformRequest(request: ChatCompletionRequest): OpenAIRequest {
    // OpenAI uses the same schema, so we can pass it through mostly unchanged
    const openAIRequest: OpenAIRequest = {
      model: request.model,
      messages: request.messages,
    };

    // Add optional parameters if provided
    if (request.max_tokens !== undefined) openAIRequest.max_tokens = request.max_tokens;
    if (request.temperature !== undefined) openAIRequest.temperature = request.temperature;
    if (request.top_p !== undefined) openAIRequest.top_p = request.top_p;
    if (request.n !== undefined) openAIRequest.n = request.n;
    if (request.stream !== undefined) openAIRequest.stream = request.stream;
    if (request.stop !== undefined) openAIRequest.stop = request.stop;
    if (request.presence_penalty !== undefined) openAIRequest.presence_penalty = request.presence_penalty;
    if (request.frequency_penalty !== undefined) openAIRequest.frequency_penalty = request.frequency_penalty;
    if (request.user !== undefined) openAIRequest.user = request.user;

    return openAIRequest;
  }

  transformResponse(response: unknown): ChatCompletionResponse {
    const openAIResponse = response as OpenAIResponse;
    
    // OpenAI response already matches our schema, so we can return it with provider info
    return {
      ...openAIResponse,
      provider: this.name,
    };
  }

  transformStreamChunk(chunk: unknown): ChatCompletionChunk {
    const openAIChunk = chunk as OpenAIStreamChunk;
    
    // OpenAI streaming chunks already match our schema, so we can return with provider info
    return {
      ...openAIChunk,
      provider: this.name,
    };
  }

  protected getEndpoint(): string {
    return '/v1/chat/completions';
  }

  // Override to provide better model mapping
  public override isModelSupported(model: string): boolean {
    // Check exact match first
    if (this.config.models.includes(model)) {
      return true;
    }

    // Check for model aliases or versions
    const modelAliases: Record<string, string[]> = {
      'gpt-3.5-turbo': ['gpt-3.5-turbo-0613', 'gpt-3.5-turbo-16k'],
      'gpt-4': ['gpt-4-0613', 'gpt-4-32k'],
    };

    for (const [baseModel, aliases] of Object.entries(modelAliases)) {
      if (this.config.models.includes(baseModel) && aliases.includes(model)) {
        return true;
      }
    }

    return false;
  }
}

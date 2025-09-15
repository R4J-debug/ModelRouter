import { BaseProvider } from './BaseProvider';
import { ChatCompletionRequest, ChatCompletionResponse, ChatCompletionChunk, ProviderConfig } from '../types';
import { logger } from '../utils/logger';

interface AnthropicRequest {
  model: string;
  max_tokens: number;
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
  }>;
  system?: string;
  temperature?: number;
  top_p?: number;
  stop_sequences?: string[];
}

interface AnthropicResponse {
  id: string;
  type: 'message';
  role: 'assistant';
  content: Array<{
    type: 'text';
    text: string;
  }>;
  model: string;
  stop_reason: 'end_turn' | 'max_tokens' | 'stop_sequence' | null;
  stop_sequence?: string;
  usage: {
    input_tokens: number;
    output_tokens: number;
  };
}

export class AnthropicProvider extends BaseProvider {
  constructor(config: ProviderConfig) {
    super(config);
    
    // Set Anthropic-specific headers
    this.client.defaults.headers.common['x-api-key'] = config.apiKey;
    this.client.defaults.headers.common['anthropic-version'] = '2023-06-01';
  }

  async isHealthy(): Promise<boolean> {
    try {
      // Anthropic doesn't have a dedicated health endpoint, so we'll do a minimal completion
      const response = await this.client.post('/v1/messages', {
        model: 'claude-3-haiku-20240307',
        max_tokens: 1,
        messages: [{ role: 'user', content: 'ping' }],
      }, {
        timeout: 5000,
      });
      return response.status === 200;
    } catch (error) {
      logger.warn('Anthropic health check failed', {
        provider: this.name,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return false;
    }
  }

  transformRequest(request: ChatCompletionRequest): AnthropicRequest {
    // Extract system message if present
    let systemMessage = '';
    const messages = request.messages.filter(msg => {
      if (msg.role === 'system') {
        systemMessage = msg.content;
        return false;
      }
      return true;
    });

    // Transform messages to Anthropic format (no system role in messages)
    const anthropicMessages = messages.map(msg => ({
      role: msg.role as 'user' | 'assistant',
      content: msg.content,
    }));

    const anthropicRequest: AnthropicRequest = {
      model: this.mapModelName(request.model),
      max_tokens: request.max_tokens || this.config.maxTokens,
      messages: anthropicMessages,
    };

    // Add system message if present
    if (systemMessage) {
      anthropicRequest.system = systemMessage;
    }

    // Add optional parameters
    if (request.temperature !== undefined) {
      anthropicRequest.temperature = request.temperature;
    }
    if (request.top_p !== undefined) {
      anthropicRequest.top_p = request.top_p;
    }
    if (request.stop) {
      anthropicRequest.stop_sequences = Array.isArray(request.stop) ? request.stop : [request.stop];
    }

    return anthropicRequest;
  }

  transformResponse(response: unknown): ChatCompletionResponse {
    const anthropicResponse = response as AnthropicResponse;
    
    // Transform Anthropic response to OpenAI-compatible format
    const content = anthropicResponse.content
      .filter(item => item.type === 'text')
      .map(item => item.text)
      .join('');

    const finishReason = this.mapFinishReason(anthropicResponse.stop_reason);

    return {
      id: anthropicResponse.id,
      object: 'chat.completion',
      created: this.getCurrentTimestamp(),
      model: anthropicResponse.model,
      choices: [{
        index: 0,
        message: {
          role: 'assistant',
          content,
        },
        finish_reason: finishReason,
      }],
      usage: {
        prompt_tokens: anthropicResponse.usage.input_tokens,
        completion_tokens: anthropicResponse.usage.output_tokens,
        total_tokens: anthropicResponse.usage.input_tokens + anthropicResponse.usage.output_tokens,
      },
      provider: this.name,
    };
  }

  transformStreamChunk(chunk: unknown): ChatCompletionChunk {
    // Anthropic streaming format is different, so we need to adapt it
    const anthropicChunk = chunk as any;
    
    // Create a basic streaming chunk structure
    // Note: This is a simplified implementation since Anthropic's streaming differs
    return {
      id: anthropicChunk.id || 'chatcmpl-' + Date.now(),
      object: 'chat.completion.chunk',
      created: Math.floor(Date.now() / 1000),
      model: anthropicChunk.model || 'claude-3-sonnet',
      choices: [{
        index: 0,
        delta: {
          role: 'assistant',
          content: anthropicChunk.delta?.text || '',
        },
        finish_reason: anthropicChunk.stop_reason ? this.mapFinishReason(anthropicChunk.stop_reason) : null,
      }],
      provider: this.name,
    };
  }

  protected getEndpoint(): string {
    return '/v1/messages';
  }

  private mapModelName(model: string): string {
    // Map common model names to Anthropic model names
    const modelMap: Record<string, string> = {
      'claude-3-sonnet': 'claude-3-sonnet-20240229',
      'claude-3-opus': 'claude-3-opus-20240229',
      'claude-3-haiku': 'claude-3-haiku-20240307',
    };

    return modelMap[model] || model;
  }

  private mapFinishReason(stopReason: string | null): 'stop' | 'length' | 'content_filter' | null {
    switch (stopReason) {
      case 'end_turn':
      case 'stop_sequence':
        return 'stop';
      case 'max_tokens':
        return 'length';
      default:
        return null;
    }
  }

  // Override to provide better model mapping
  public override isModelSupported(model: string): boolean {
    // Check exact match first
    if (this.config.models.includes(model)) {
      return true;
    }

    // Check for model aliases
    const modelAliases: Record<string, string[]> = {
      'claude-3-sonnet-20240229': ['claude-3-sonnet'],
      'claude-3-opus-20240229': ['claude-3-opus'],
      'claude-3-haiku-20240307': ['claude-3-haiku'],
    };

    for (const [baseModel, aliases] of Object.entries(modelAliases)) {
      if (this.config.models.includes(baseModel) && aliases.includes(model)) {
        return true;
      }
    }

    return false;
  }
}

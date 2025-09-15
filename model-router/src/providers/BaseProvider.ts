import axios, { AxiosInstance, AxiosRequestConfig } from 'axios';
import { ChatCompletionRequest, ChatCompletionResponse, ChatCompletionChunk, ProviderAdapter, ProviderConfig } from '../types';
import { logger } from '../utils/logger';
import { v4 as uuidv4 } from 'uuid';
import { Readable } from 'stream';

export abstract class BaseProvider implements ProviderAdapter {
  protected client: AxiosInstance;
  protected config: ProviderConfig;
  public name: string;

  constructor(config: ProviderConfig) {
    this.config = config;
    this.name = config.name;
    
    this.client = axios.create({
      baseURL: config.baseUrl,
      timeout: parseInt(process.env.PROVIDER_TIMEOUT_MS || '10000'),
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'ModelRouter/1.0.0',
      },
    });

    // Add request interceptor for logging
    this.client.interceptors.request.use(
      (config) => {
        logger.debug('Making request to provider', {
          provider: this.name,
          url: config.url,
          method: config.method,
        });
        return config;
      },
      (error) => {
        logger.error('Request interceptor error', { provider: this.name, error });
        return Promise.reject(error);
      }
    );

    // Add response interceptor for logging
    this.client.interceptors.response.use(
      (response) => {
        logger.debug('Received response from provider', {
          provider: this.name,
          status: response.status,
          duration: Date.now() - (response.config as any).startTime,
        });
        return response;
      },
      (error) => {
        logger.error('Provider request failed', {
          provider: this.name,
          error: error.message,
          status: error.response?.status,
          statusText: error.response?.statusText,
        });
        return Promise.reject(error);
      }
    );
  }

  abstract isHealthy(): Promise<boolean>;
  abstract transformRequest(request: ChatCompletionRequest): unknown;
  abstract transformResponse(response: unknown): ChatCompletionResponse;
  abstract transformStreamChunk?(chunk: unknown): ChatCompletionChunk;

  async makeRequest(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    try {
      const startTime = Date.now();
      const transformedRequest = this.transformRequest(request);
      
      // Add start time to config for duration calculation
      const requestConfig: AxiosRequestConfig & { startTime: number } = {
        startTime,
      };

      const response = await this.client.post(
        this.getEndpoint(),
        transformedRequest,
        requestConfig
      );

      const transformedResponse = this.transformResponse(response.data);
      
      // Add routing information
      transformedResponse.routing_info = {
        selected_provider: this.name,
        latency_ms: Date.now() - startTime,
        attempts: 1,
      };

      return transformedResponse;
    } catch (error) {
      logger.error('Provider request failed', {
        provider: this.name,
        model: request.model,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  async makeStreamingRequest(request: ChatCompletionRequest): Promise<NodeJS.ReadableStream> {
    try {
      const transformedRequest = this.transformRequest(request);
      
      const response = await this.client.post(
        this.getEndpoint(),
        transformedRequest,
        {
          responseType: 'stream',
          headers: {
            'Accept': 'text/event-stream',
            'Cache-Control': 'no-cache',
          },
        }
      );

      return response.data;
    } catch (error) {
      logger.error('Provider streaming request failed', {
        provider: this.name,
        model: request.model,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  protected abstract getEndpoint(): string;

  protected getAuthHeaders(): Record<string, string> {
    return {
      'Authorization': `Bearer ${this.config.apiKey}`,
    };
  }

  protected generateId(): string {
    return `chatcmpl-${uuidv4().replace(/-/g, '')}`;
  }

  protected getCurrentTimestamp(): number {
    return Math.floor(Date.now() / 1000);
  }

  public isModelSupported(model: string): boolean {
    return this.config.models.includes(model);
  }

  public getMaxTokens(): number {
    return this.config.maxTokens;
  }

  public getPriority(): number {
    return this.config.priority;
  }

  public isEnabled(): boolean {
    return this.config.enabled;
  }
}

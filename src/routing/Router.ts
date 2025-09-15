import { ChatCompletionRequest, ChatCompletionResponse, ChatCompletionChunk, ProviderAdapter, TenantConfig, ProviderHealth, RequestMetrics, ErrorCodes, ApiError } from '../types';
import { ConfigManager } from '../config/ConfigManager';
import { HealthMonitor } from './HealthMonitor';
import { MetricsCollector } from '../metrics/MetricsCollector';
import { logger, createRequestLogger } from '../utils/logger';
import { v4 as uuidv4 } from 'uuid';
import { Readable } from 'stream';

export class Router {
  private providers: Map<string, ProviderAdapter> = new Map();
  private configManager: ConfigManager;
  private healthMonitor: HealthMonitor;
  private metricsCollector: MetricsCollector;

  constructor(
    providers: ProviderAdapter[],
    configManager: ConfigManager,
    healthMonitor: HealthMonitor,
    metricsCollector: MetricsCollector
  ) {
    this.configManager = configManager;
    this.healthMonitor = healthMonitor;
    this.metricsCollector = metricsCollector;
    
    // Initialize providers
    providers.forEach(provider => {
      this.providers.set(provider.name, provider);
    });

    logger.info('Router initialized', { 
      providersCount: this.providers.size,
      providers: Array.from(this.providers.keys()) 
    });
  }

  async routeRequest(
    request: ChatCompletionRequest,
    tenantConfig: TenantConfig,
    requestId: string = uuidv4()
  ): Promise<ChatCompletionResponse> {
    const requestLogger = createRequestLogger(requestId, tenantConfig.id);
    const startTime = new Date();

    requestLogger.info('Routing request', {
      model: request.model,
      strategy: tenantConfig.routingPolicy.strategy,
      allowedProviders: tenantConfig.allowedProviders,
    });

    try {
      // Get candidate providers based on tenant configuration and model support
      const candidateProviders = this.getCandidateProviders(request, tenantConfig);
      
      if (candidateProviders.length === 0) {
        throw this.createError(
          ErrorCodes.MODEL_NOT_SUPPORTED,
          `No providers available for model: ${request.model}`,
          400
        );
      }

      // Sort providers based on routing strategy
      const sortedProviders = this.sortProvidersByStrategy(
        candidateProviders,
        tenantConfig.routingPolicy.strategy
      );

      let lastError: Error | null = null;
      let attempts = 0;
      const maxRetries = tenantConfig.routingPolicy.maxRetries || 3;

      // Try providers in order with failover
      for (const provider of sortedProviders) {
        if (attempts >= maxRetries) {
          break;
        }

        attempts++;
        
        try {
          requestLogger.info('Attempting request with provider', {
            provider: provider.name,
            attempt: attempts,
            maxRetries,
          });

          const response = await provider.makeRequest(request);
          
          // Record successful request
          this.recordRequest({
            requestId,
            tenantId: tenantConfig.id,
            provider: provider.name,
            model: request.model,
            startTime,
            endTime: new Date(),
            latency: Date.now() - startTime.getTime(),
            success: true,
            tokensUsed: response.usage.total_tokens,
          });

          // Update routing info with actual attempts
          if (response.routing_info) {
            response.routing_info.attempts = attempts;
          }

          requestLogger.info('Request completed successfully', {
            provider: provider.name,
            latency: Date.now() - startTime.getTime(),
            attempts,
          });

          return response;
        } catch (error) {
          lastError = error as Error;
          
          requestLogger.warn('Provider request failed', {
            provider: provider.name,
            attempt: attempts,
            error: lastError.message,
          });

          // Record failed request
          this.recordRequest({
            requestId,
            tenantId: tenantConfig.id,
            provider: provider.name,
            model: request.model,
            startTime,
            endTime: new Date(),
            latency: Date.now() - startTime.getTime(),
            success: false,
            error: lastError.message,
            tokensUsed: 0,
          });

          // Mark provider as potentially unhealthy
          this.healthMonitor.recordFailure(provider.name);

          // Continue to next provider if failover is enabled
          if (!tenantConfig.routingPolicy.failoverEnabled) {
            break;
          }
        }
      }

      // All providers failed
      throw this.createError(
        ErrorCodes.PROVIDER_UNAVAILABLE,
        `All providers failed. Last error: ${lastError?.message || 'Unknown error'}`,
        503
      );

    } catch (error) {
      requestLogger.error('Request routing failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        latency: Date.now() - startTime.getTime(),
      });

      if (error instanceof Error && 'statusCode' in error) {
        throw error;
      }

      throw this.createError(
        ErrorCodes.INTERNAL_ERROR,
        'Internal routing error',
        500
      );
    }
  }

  private getCandidateProviders(
    request: ChatCompletionRequest,
    tenantConfig: TenantConfig
  ): ProviderAdapter[] {
    const candidates: ProviderAdapter[] = [];

    for (const providerName of tenantConfig.allowedProviders) {
      const provider = this.providers.get(providerName);
      
      if (!provider) {
        logger.warn('Provider not found', { provider: providerName });
        continue;
      }

      // Check if provider is enabled
      if (!provider.isEnabled()) {
        continue;
      }

      // Check if provider supports the requested model
      if (!provider.isModelSupported(request.model)) {
        continue;
      }

      // Check if provider is healthy
      const health = this.healthMonitor.getHealth(providerName);
      if (!health.healthy) {
        logger.debug('Skipping unhealthy provider', { 
          provider: providerName,
          consecutiveFailures: health.consecutiveFailures 
        });
        continue;
      }

      candidates.push(provider);
    }

    return candidates;
  }

  private sortProvidersByStrategy(
    providers: ProviderAdapter[],
    strategy: string
  ): ProviderAdapter[] {
    switch (strategy) {
      case 'round_robin':
        return this.sortByRoundRobin(providers);
      
      case 'least_latency':
        return this.sortByLatency(providers);
      
      case 'lowest_cost':
        return this.sortByCost(providers);
      
      case 'custom':
        return this.sortByCustomRules(providers);
      
      default:
        logger.warn('Unknown routing strategy, using priority', { strategy });
        return this.sortByPriority(providers);
    }
  }

  private sortByRoundRobin(providers: ProviderAdapter[]): ProviderAdapter[] {
    // Simple round-robin based on current time
    const index = Date.now() % providers.length;
    return [...providers.slice(index), ...providers.slice(0, index)];
  }

  private sortByLatency(providers: ProviderAdapter[]): ProviderAdapter[] {
    return providers.sort((a, b) => {
      const healthA = this.healthMonitor.getHealth(a.name);
      const healthB = this.healthMonitor.getHealth(b.name);
      
      // Prioritize healthy providers
      if (healthA.healthy !== healthB.healthy) {
        return healthA.healthy ? -1 : 1;
      }
      
      return healthA.latency - healthB.latency;
    });
  }

  private sortByCost(providers: ProviderAdapter[]): ProviderAdapter[] {
    // For now, sort by priority as a proxy for cost
    // In a real implementation, you'd have cost data
    return this.sortByPriority(providers);
  }

  private sortByPriority(providers: ProviderAdapter[]): ProviderAdapter[] {
    return providers.sort((a, b) => a.getPriority() - b.getPriority());
  }

  private sortByCustomRules(providers: ProviderAdapter[]): ProviderAdapter[] {
    // For now, fall back to priority
    // In a real implementation, you'd evaluate custom rules
    return this.sortByPriority(providers);
  }

  private recordRequest(metrics: RequestMetrics): void {
    try {
      this.metricsCollector.recordRequest(metrics);
    } catch (error) {
      logger.error('Failed to record request metrics', { error });
    }
  }

  private createError(code: ErrorCodes, message: string, statusCode: number): ApiError {
    return {
      code,
      message,
      statusCode,
    } as ApiError;
  }

  async streamRequest(
    request: ChatCompletionRequest,
    tenantConfig: TenantConfig,
    requestId: string = uuidv4()
  ): Promise<NodeJS.ReadableStream> {
    const requestLogger = createRequestLogger(requestId, tenantConfig.id);
    const startTime = new Date();

    requestLogger.info('Streaming request', {
      model: request.model,
      strategy: tenantConfig.routingPolicy.strategy,
      allowedProviders: tenantConfig.allowedProviders,
    });

    try {
      // Get candidate providers
      const candidates = this.getCandidateProviders(request, tenantConfig);
      
      if (candidates.length === 0) {
        throw this.createError(
          ErrorCodes.PROVIDER_UNAVAILABLE,
          'No available providers for this request',
          503
        );
      }

      // Sort providers by strategy
      const sortedProviders = this.sortProvidersByStrategy(candidates, tenantConfig.routingPolicy.strategy);
      
      let lastError: Error | null = null;
      let attempts = 0;
      const maxRetries = tenantConfig.routingPolicy.maxRetries || 3;

      // Try providers with failover
      for (const provider of sortedProviders) {
        if (attempts >= maxRetries) {
          break;
        }

        attempts++;

        try {
          requestLogger.info('Attempting streaming request with provider', {
            provider: provider.name,
            attempt: attempts,
            maxRetries,
          });

          // Check if provider supports streaming
          if (!provider.makeStreamingRequest) {
            requestLogger.warn('Provider does not support streaming, falling back to regular request', {
              provider: provider.name,
            });
            
            // Fallback to regular request and simulate streaming
            const response = await provider.makeRequest(request);
            return this.createSimulatedStream(response, provider);
          }

          const stream = await provider.makeStreamingRequest(request);
          
          // Record successful request
          this.recordRequest({
            requestId,
            tenantId: tenantConfig.id,
            provider: provider.name,
            model: request.model,
            startTime,
            endTime: new Date(),
            latency: Date.now() - startTime.getTime(),
            success: true,
            tokensUsed: 0, // Will be updated when stream completes
          });

          requestLogger.info('Streaming request initiated successfully', {
            provider: provider.name,
            attempts,
          });

          return stream;
        } catch (error) {
          lastError = error as Error;
          
          requestLogger.warn('Provider streaming failed, trying next', {
            provider: provider.name,
            error: lastError.message,
            attempt: attempts,
          });

          // Record failed request
          this.recordRequest({
            requestId,
            tenantId: tenantConfig.id,
            provider: provider.name,
            model: request.model,
            startTime,
            endTime: new Date(),
            latency: Date.now() - startTime.getTime(),
            success: false,
            error: lastError.message,
            tokensUsed: 0,
          });

          // Continue to next provider if failover is enabled
          if (!tenantConfig.routingPolicy.failoverEnabled) {
            break;
          }
        }
      }

      // All providers failed
      throw this.createError(
        ErrorCodes.PROVIDER_UNAVAILABLE,
        `All providers failed for streaming. Last error: ${lastError?.message || 'Unknown error'}`,
        503
      );

    } catch (error) {
      requestLogger.error('Streaming request routing failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        latency: Date.now() - startTime.getTime(),
      });

      if (error instanceof Error && 'statusCode' in error) {
        throw error;
      }

      throw this.createError(
        ErrorCodes.INTERNAL_ERROR,
        'Internal streaming routing error',
        500
      );
    }
  }

  private createSimulatedStream(response: ChatCompletionResponse, provider: ProviderAdapter): NodeJS.ReadableStream {
    const content = response.choices[0]?.message?.content || '';
    const chunks = content.split(' '); // Simple word-based chunking
    
    let chunkIndex = 0;
    const streamId = response.id;

    return new Readable({
      read() {
        if (chunkIndex < chunks.length) {
          const chunk: ChatCompletionChunk = {
            id: streamId,
            object: 'chat.completion.chunk',
            created: response.created,
            model: response.model,
            choices: [{
              index: 0,
              delta: {
                content: chunks[chunkIndex] + (chunkIndex < chunks.length - 1 ? ' ' : ''),
              },
              finish_reason: chunkIndex === chunks.length - 1 ? 'stop' : null,
            }],
            provider: provider.name,
          };

          this.push(`data: ${JSON.stringify(chunk)}\n\n`);
          chunkIndex++;
        } else {
          this.push('data: [DONE]\n\n');
          this.push(null); // End the stream
        }
      }
    });
  }

  public addProvider(provider: ProviderAdapter): void {
    this.providers.set(provider.name, provider);
    logger.info('Provider added to router', { provider: provider.name });
  }

  public removeProvider(providerName: string): void {
    this.providers.delete(providerName);
    logger.info('Provider removed from router', { provider: providerName });
  }

  public getProviders(): string[] {
    return Array.from(this.providers.keys());
  }

  public getHealthyProviders(): string[] {
    return Array.from(this.providers.keys()).filter(name => {
      const health = this.healthMonitor.getHealth(name);
      return health.healthy;
    });
  }
}

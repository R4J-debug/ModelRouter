import * as client from 'prom-client';
import { RequestMetrics } from '../types';
import { logger } from '../utils/logger';

export class MetricsCollector {
  private register: client.Registry;
  
  // Request metrics
  private requestCounter!: client.Counter<string>;
  private requestDuration!: client.Histogram<string>;
  private requestErrors!: client.Counter<string>;
  private tokensUsed!: client.Counter<string>;
  
  // Provider metrics
  private providerHealthGauge!: client.Gauge<string>;
  private providerLatencyGauge!: client.Gauge<string>;
  
  // Tenant metrics
  private tenantQuotaGauge!: client.Gauge<string>;
  
  // System metrics
  private activeConnections!: client.Gauge<string>;
  
  constructor() {
    this.register = new client.Registry();
    
    // Enable default metrics (memory, CPU, etc.)
    client.collectDefaultMetrics({ register: this.register });
    
    this.initializeMetrics();
    logger.info('Metrics collector initialized');
  }

  private initializeMetrics(): void {
    // Request counter
    this.requestCounter = new client.Counter({
      name: 'model_router_requests_total',
      help: 'Total number of requests',
      labelNames: ['tenant_id', 'provider', 'model', 'status'],
      registers: [this.register],
    });

    // Request duration histogram
    this.requestDuration = new client.Histogram({
      name: 'model_router_request_duration_seconds',
      help: 'Request duration in seconds',
      labelNames: ['tenant_id', 'provider', 'model'],
      buckets: [0.1, 0.5, 1.0, 2.0, 5.0, 10.0, 30.0],
      registers: [this.register],
    });

    // Error counter
    this.requestErrors = new client.Counter({
      name: 'model_router_errors_total',
      help: 'Total number of errors',
      labelNames: ['tenant_id', 'provider', 'model', 'error_type'],
      registers: [this.register],
    });

    // Tokens used counter
    this.tokensUsed = new client.Counter({
      name: 'model_router_tokens_total',
      help: 'Total number of tokens used',
      labelNames: ['tenant_id', 'provider', 'model', 'type'],
      registers: [this.register],
    });

    // Provider health gauge
    this.providerHealthGauge = new client.Gauge({
      name: 'model_router_provider_health',
      help: 'Provider health status (1 = healthy, 0 = unhealthy)',
      labelNames: ['provider'],
      registers: [this.register],
    });

    // Provider latency gauge
    this.providerLatencyGauge = new client.Gauge({
      name: 'model_router_provider_latency_seconds',
      help: 'Provider latency in seconds',
      labelNames: ['provider'],
      registers: [this.register],
    });

    // Tenant quota gauge
    this.tenantQuotaGauge = new client.Gauge({
      name: 'model_router_tenant_quota_usage',
      help: 'Tenant quota usage percentage',
      labelNames: ['tenant_id', 'quota_type'],
      registers: [this.register],
    });

    // Active connections gauge
    this.activeConnections = new client.Gauge({
      name: 'model_router_active_connections',
      help: 'Number of active connections',
      registers: [this.register],
    });
  }

  public recordRequest(metrics: RequestMetrics): void {
    try {
      const labels = {
        tenant_id: metrics.tenantId,
        provider: metrics.provider,
        model: metrics.model,
      };

      // Record request count
      this.requestCounter
        .labels({
          ...labels,
          status: metrics.success ? 'success' : 'error',
        })
        .inc();

      // Record request duration
      if (metrics.latency !== undefined) {
        this.requestDuration
          .labels(labels)
          .observe(metrics.latency / 1000); // Convert to seconds
      }

      // Record errors
      if (!metrics.success && metrics.error) {
        this.requestErrors
          .labels({
            ...labels,
            error_type: this.categorizeError(metrics.error),
          })
          .inc();
      }

      // Record tokens used
      if (metrics.tokensUsed > 0) {
        this.tokensUsed
          .labels({
            ...labels,
            type: 'total',
          })
          .inc(metrics.tokensUsed);
      }

      logger.debug('Request metrics recorded', {
        requestId: metrics.requestId,
        tenant: metrics.tenantId,
        provider: metrics.provider,
        success: metrics.success,
        tokens: metrics.tokensUsed,
      });
    } catch (error) {
      logger.error('Failed to record request metrics', { error, metrics });
    }
  }

  private categorizeError(error: string): string {
    const errorLower = error.toLowerCase();
    
    if (errorLower.includes('timeout')) return 'timeout';
    if (errorLower.includes('rate limit')) return 'rate_limit';
    if (errorLower.includes('quota')) return 'quota_exceeded';
    if (errorLower.includes('auth')) return 'authentication';
    if (errorLower.includes('permission')) return 'authorization';
    if (errorLower.includes('model')) return 'model_error';
    if (errorLower.includes('network')) return 'network';
    
    return 'unknown';
  }

  public updateProviderHealth(provider: string, healthy: boolean, latency: number): void {
    try {
      this.providerHealthGauge
        .labels({ provider })
        .set(healthy ? 1 : 0);

      this.providerLatencyGauge
        .labels({ provider })
        .set(latency / 1000); // Convert to seconds
    } catch (error) {
      logger.error('Failed to update provider health metrics', { error, provider });
    }
  }

  public updateTenantQuota(
    tenantId: string,
    quotaType: 'requests' | 'tokens' | 'cost',
    usagePercentage: number
  ): void {
    try {
      this.tenantQuotaGauge
        .labels({
          tenant_id: tenantId,
          quota_type: quotaType,
        })
        .set(usagePercentage);
    } catch (error) {
      logger.error('Failed to update tenant quota metrics', { error, tenantId, quotaType });
    }
  }

  public setActiveConnections(count: number): void {
    try {
      this.activeConnections.set(count);
    } catch (error) {
      logger.error('Failed to set active connections metric', { error });
    }
  }

  public incrementActiveConnections(): void {
    try {
      this.activeConnections.inc();
    } catch (error) {
      logger.error('Failed to increment active connections', { error });
    }
  }

  public decrementActiveConnections(): void {
    try {
      this.activeConnections.dec();
    } catch (error) {
      logger.error('Failed to decrement active connections', { error });
    }
  }

  public async getMetrics(): Promise<string> {
    try {
      return await this.register.metrics();
    } catch (error) {
      logger.error('Failed to get metrics', { error });
      return '';
    }
  }

  public getRegister(): client.Registry {
    return this.register;
  }

  public clearMetrics(): void {
    try {
      this.register.clear();
      logger.info('Metrics cleared');
    } catch (error) {
      logger.error('Failed to clear metrics', { error });
    }
  }

  // Custom metrics for specific business logic
  public recordProviderSwitch(fromProvider: string, toProvider: string, reason: string): void {
    try {
      const switchCounter = this.register.getSingleMetric('model_router_provider_switches_total') as client.Counter<string> ||
        new client.Counter({
          name: 'model_router_provider_switches_total',
          help: 'Total number of provider switches',
          labelNames: ['from_provider', 'to_provider', 'reason'],
          registers: [this.register],
        });

      switchCounter
        .labels({
          from_provider: fromProvider,
          to_provider: toProvider,
          reason,
        })
        .inc();
    } catch (error) {
      logger.error('Failed to record provider switch', { error });
    }
  }

  public recordCacheHit(tenantId: string, provider: string, hit: boolean): void {
    try {
      const cacheCounter = this.register.getSingleMetric('model_router_cache_total') as client.Counter<string> ||
        new client.Counter({
          name: 'model_router_cache_total',
          help: 'Total number of cache operations',
          labelNames: ['tenant_id', 'provider', 'result'],
          registers: [this.register],
        });

      cacheCounter
        .labels({
          tenant_id: tenantId,
          provider,
          result: hit ? 'hit' : 'miss',
        })
        .inc();
    } catch (error) {
      logger.error('Failed to record cache metric', { error });
    }
  }

  // Get summary statistics
  public async getStatistics(): Promise<{
    totalRequests: number;
    successRate: number;
    averageLatency: number;
    errorRate: number;
  }> {
    try {
      const metrics = await this.getMetrics();
      
      // Parse metrics to calculate statistics
      // This is a simplified implementation
      const lines = metrics.split('\n');
      let totalRequests = 0;
      let successfulRequests = 0;
      
      for (const line of lines) {
        if (line.startsWith('model_router_requests_total{')) {
          const match = line.match(/model_router_requests_total\{.*status="(\w+)".*\}\s+(\d+)/);
          if (match) {
            const [, status, count] = match;
            if (count !== undefined) {
              const requestCount = parseInt(count, 10);
              totalRequests += requestCount;
              if (status === 'success') {
                successfulRequests += requestCount;
              }
            }
          }
        }
      }

      return {
        totalRequests,
        successRate: totalRequests > 0 ? successfulRequests / totalRequests : 0,
        averageLatency: 0, // Would need more complex parsing
        errorRate: totalRequests > 0 ? (totalRequests - successfulRequests) / totalRequests : 0,
      };
    } catch (error) {
      logger.error('Failed to get statistics', { error });
      return {
        totalRequests: 0,
        successRate: 0,
        averageLatency: 0,
        errorRate: 0,
      };
    }
  }
}

import { ProviderAdapter, ProviderHealth } from '../types';
import { logger } from '../utils/logger';
import cron from 'node-cron';

export class HealthMonitor {
  private healthStatus: Map<string, ProviderHealth> = new Map();
  private providers: Map<string, ProviderAdapter> = new Map();
  private healthCheckInterval: number;
  private maxConsecutiveFailures: number = 3;
  private healthCheckJob: cron.ScheduledTask | null = null;

  constructor(
    providers: ProviderAdapter[],
    healthCheckInterval: number = 30000
  ) {
    this.healthCheckInterval = healthCheckInterval;
    
    // Initialize providers and health status
    providers.forEach(provider => {
      this.providers.set(provider.name, provider);
      this.healthStatus.set(provider.name, {
        provider: provider.name,
        healthy: true,
        latency: 0,
        lastChecked: new Date(),
        errorRate: 0,
        consecutiveFailures: 0,
      });
    });

    this.startHealthChecks();
    logger.info('Health monitor initialized', { 
      providersCount: this.providers.size,
      checkInterval: this.healthCheckInterval 
    });
  }

  private startHealthChecks(): void {
    // Convert interval to cron format (every N seconds)
    const intervalSeconds = Math.floor(this.healthCheckInterval / 1000);
    const cronExpression = `*/${intervalSeconds} * * * * *`;

    this.healthCheckJob = cron.schedule(cronExpression, async () => {
      await this.performHealthChecks();
    });

    logger.info('Health check scheduler started', { cronExpression });
  }

  private async performHealthChecks(): Promise<void> {
    const healthCheckPromises = Array.from(this.providers.values()).map(
      provider => this.checkProviderHealth(provider)
    );

    await Promise.allSettled(healthCheckPromises);
  }

  private async checkProviderHealth(provider: ProviderAdapter): Promise<void> {
    const startTime = Date.now();
    let isHealthy = false;
    let error: string | undefined;

    try {
      isHealthy = await provider.isHealthy();
    } catch (err) {
      error = err instanceof Error ? err.message : 'Unknown error';
      isHealthy = false;
    }

    const latency = Date.now() - startTime;
    const currentHealth = this.healthStatus.get(provider.name);
    
    if (!currentHealth) {
      logger.error('Health status not found for provider', { provider: provider.name });
      return;
    }

    // Update health status
    const newHealth: ProviderHealth = {
      ...currentHealth,
      healthy: isHealthy,
      latency: this.calculateMovingAverage(currentHealth.latency, latency),
      lastChecked: new Date(),
      consecutiveFailures: isHealthy ? 0 : currentHealth.consecutiveFailures + 1,
      errorRate: this.calculateErrorRate(currentHealth.errorRate, isHealthy),
    };

    // Mark as unhealthy if too many consecutive failures
    if (newHealth.consecutiveFailures >= this.maxConsecutiveFailures) {
      newHealth.healthy = false;
    }

    this.healthStatus.set(provider.name, newHealth);

    // Log health status changes
    if (currentHealth.healthy !== newHealth.healthy) {
      logger.warn('Provider health status changed', {
        provider: provider.name,
        healthy: newHealth.healthy,
        consecutiveFailures: newHealth.consecutiveFailures,
        latency,
        error,
      });
    } else {
      logger.debug('Health check completed', {
        provider: provider.name,
        healthy: newHealth.healthy,
        latency,
      });
    }
  }

  private calculateMovingAverage(currentAvg: number, newValue: number): number {
    // Simple exponential moving average with alpha = 0.3
    const alpha = 0.3;
    return Math.round(alpha * newValue + (1 - alpha) * currentAvg);
  }

  private calculateErrorRate(currentRate: number, success: boolean): number {
    // Simple moving average error rate
    const alpha = 0.1;
    const errorValue = success ? 0 : 1;
    return Math.min(1, Math.max(0, alpha * errorValue + (1 - alpha) * currentRate));
  }

  public getHealth(providerName: string): ProviderHealth {
    const health = this.healthStatus.get(providerName);
    if (!health) {
      throw new Error(`Provider health not found: ${providerName}`);
    }
    return health;
  }

  public getAllHealthStatuses(): ProviderHealth[] {
    return Array.from(this.healthStatus.values());
  }

  public getHealthyProviders(): string[] {
    return Array.from(this.healthStatus.entries())
      .filter(([, health]) => health.healthy)
      .map(([name]) => name);
  }

  public getUnhealthyProviders(): string[] {
    return Array.from(this.healthStatus.entries())
      .filter(([, health]) => !health.healthy)
      .map(([name]) => name);
  }

  public recordFailure(providerName: string): void {
    const health = this.healthStatus.get(providerName);
    if (!health) {
      logger.error('Cannot record failure for unknown provider', { provider: providerName });
      return;
    }

    const updatedHealth: ProviderHealth = {
      ...health,
      consecutiveFailures: health.consecutiveFailures + 1,
      errorRate: this.calculateErrorRate(health.errorRate, false),
    };

    // Mark as unhealthy if too many consecutive failures
    if (updatedHealth.consecutiveFailures >= this.maxConsecutiveFailures) {
      updatedHealth.healthy = false;
      logger.warn('Provider marked as unhealthy due to consecutive failures', {
        provider: providerName,
        consecutiveFailures: updatedHealth.consecutiveFailures,
      });
    }

    this.healthStatus.set(providerName, updatedHealth);
  }

  public recordSuccess(providerName: string, latency: number): void {
    const health = this.healthStatus.get(providerName);
    if (!health) {
      logger.error('Cannot record success for unknown provider', { provider: providerName });
      return;
    }

    const updatedHealth: ProviderHealth = {
      ...health,
      healthy: true,
      latency: this.calculateMovingAverage(health.latency, latency),
      consecutiveFailures: 0,
      errorRate: this.calculateErrorRate(health.errorRate, true),
    };

    this.healthStatus.set(providerName, updatedHealth);
  }

  public forceHealthCheck(providerName?: string): Promise<void> {
    if (providerName) {
      const provider = this.providers.get(providerName);
      if (!provider) {
        throw new Error(`Provider not found: ${providerName}`);
      }
      return this.checkProviderHealth(provider);
    } else {
      return this.performHealthChecks();
    }
  }

  public addProvider(provider: ProviderAdapter): void {
    this.providers.set(provider.name, provider);
    this.healthStatus.set(provider.name, {
      provider: provider.name,
      healthy: true,
      latency: 0,
      lastChecked: new Date(),
      errorRate: 0,
      consecutiveFailures: 0,
    });

    logger.info('Provider added to health monitor', { provider: provider.name });
  }

  public removeProvider(providerName: string): void {
    this.providers.delete(providerName);
    this.healthStatus.delete(providerName);
    logger.info('Provider removed from health monitor', { provider: providerName });
  }

  public stop(): void {
    if (this.healthCheckJob) {
      this.healthCheckJob.stop();
      this.healthCheckJob = null;
      logger.info('Health monitor stopped');
    }
  }

  public getStatistics(): {
    totalProviders: number;
    healthyProviders: number;
    averageLatency: number;
    averageErrorRate: number;
  } {
    const allHealth = Array.from(this.healthStatus.values());
    
    return {
      totalProviders: allHealth.length,
      healthyProviders: allHealth.filter(h => h.healthy).length,
      averageLatency: allHealth.reduce((sum, h) => sum + h.latency, 0) / allHealth.length || 0,
      averageErrorRate: allHealth.reduce((sum, h) => sum + h.errorRate, 0) / allHealth.length || 0,
    };
  }
}

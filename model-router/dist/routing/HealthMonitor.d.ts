import { ProviderAdapter, ProviderHealth } from '../types';
export declare class HealthMonitor {
    private healthStatus;
    private providers;
    private healthCheckInterval;
    private maxConsecutiveFailures;
    private healthCheckJob;
    constructor(providers: ProviderAdapter[], healthCheckInterval?: number);
    private startHealthChecks;
    private performHealthChecks;
    private checkProviderHealth;
    private calculateMovingAverage;
    private calculateErrorRate;
    getHealth(providerName: string): ProviderHealth;
    getAllHealthStatuses(): ProviderHealth[];
    getHealthyProviders(): string[];
    getUnhealthyProviders(): string[];
    recordFailure(providerName: string): void;
    recordSuccess(providerName: string, latency: number): void;
    forceHealthCheck(providerName?: string): Promise<void>;
    addProvider(provider: ProviderAdapter): void;
    removeProvider(providerName: string): void;
    stop(): void;
    getStatistics(): {
        totalProviders: number;
        healthyProviders: number;
        averageLatency: number;
        averageErrorRate: number;
    };
}
//# sourceMappingURL=HealthMonitor.d.ts.map
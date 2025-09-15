import * as client from 'prom-client';
import { RequestMetrics } from '../types';
export declare class MetricsCollector {
    private register;
    private requestCounter;
    private requestDuration;
    private requestErrors;
    private tokensUsed;
    private providerHealthGauge;
    private providerLatencyGauge;
    private tenantQuotaGauge;
    private activeConnections;
    constructor();
    private initializeMetrics;
    recordRequest(metrics: RequestMetrics): void;
    private categorizeError;
    updateProviderHealth(provider: string, healthy: boolean, latency: number): void;
    updateTenantQuota(tenantId: string, quotaType: 'requests' | 'tokens' | 'cost', usagePercentage: number): void;
    setActiveConnections(count: number): void;
    incrementActiveConnections(): void;
    decrementActiveConnections(): void;
    getMetrics(): Promise<string>;
    getRegister(): client.Registry;
    clearMetrics(): void;
    recordProviderSwitch(fromProvider: string, toProvider: string, reason: string): void;
    recordCacheHit(tenantId: string, provider: string, hit: boolean): void;
    getStatistics(): Promise<{
        totalRequests: number;
        successRate: number;
        averageLatency: number;
        errorRate: number;
    }>;
}
//# sourceMappingURL=MetricsCollector.d.ts.map
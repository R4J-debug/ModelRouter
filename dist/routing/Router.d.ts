import { ChatCompletionRequest, ChatCompletionResponse, ProviderAdapter, TenantConfig } from '../types';
import { ConfigManager } from '../config/ConfigManager';
import { HealthMonitor } from './HealthMonitor';
import { MetricsCollector } from '../metrics/MetricsCollector';
export declare class Router {
    private providers;
    private configManager;
    private healthMonitor;
    private metricsCollector;
    constructor(providers: ProviderAdapter[], configManager: ConfigManager, healthMonitor: HealthMonitor, metricsCollector: MetricsCollector);
    routeRequest(request: ChatCompletionRequest, tenantConfig: TenantConfig, requestId?: string): Promise<ChatCompletionResponse>;
    private getCandidateProviders;
    private sortProvidersByStrategy;
    private sortByRoundRobin;
    private sortByLatency;
    private sortByCost;
    private sortByPriority;
    private sortByCustomRules;
    private recordRequest;
    private createError;
    streamRequest(request: ChatCompletionRequest, tenantConfig: TenantConfig, requestId?: string): Promise<NodeJS.ReadableStream>;
    private createSimulatedStream;
    addProvider(provider: ProviderAdapter): void;
    removeProvider(providerName: string): void;
    getProviders(): string[];
    getHealthyProviders(): string[];
}
//# sourceMappingURL=Router.d.ts.map
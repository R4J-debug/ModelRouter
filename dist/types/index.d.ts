export interface ChatCompletionRequest {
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
export interface ChatCompletionResponse {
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
    provider?: string;
    routing_info?: {
        selected_provider: string;
        latency_ms: number;
        attempts: number;
    };
}
export interface ChatCompletionChunk {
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
    provider?: string;
}
export interface ProviderConfig {
    name: string;
    type: 'openai' | 'anthropic' | 'google' | 'cohere' | 'custom';
    baseUrl: string;
    apiKey: string;
    models: string[];
    enabled: boolean;
    priority: number;
    maxTokens: number;
    rateLimit?: {
        requestsPerMinute: number;
        tokensPerMinute: number;
    };
    healthCheck?: {
        endpoint: string;
        intervalMs: number;
    };
}
export interface TenantConfig {
    id: string;
    name: string;
    apiKeys: string[];
    allowedProviders: string[];
    quotas: {
        requestsPerHour: number;
        tokensPerHour: number;
        costPerHour?: number;
    };
    routingPolicy: {
        strategy: 'round_robin' | 'least_latency' | 'lowest_cost' | 'custom';
        failoverEnabled: boolean;
        maxRetries: number;
        customRules?: RoutingRule[];
    };
    enabled: boolean;
}
export interface RoutingRule {
    condition: {
        modelPattern?: string;
        userPattern?: string;
        timeOfDay?: {
            start: string;
            end: string;
        };
    };
    action: {
        preferredProviders: string[];
        fallbackProviders: string[];
    };
}
export interface ProviderHealth {
    provider: string;
    healthy: boolean;
    latency: number;
    lastChecked: Date;
    errorRate: number;
    consecutiveFailures: number;
}
export interface RequestMetrics {
    requestId: string;
    tenantId: string;
    provider: string;
    model: string;
    startTime: Date;
    endTime?: Date;
    latency?: number;
    success: boolean;
    error?: string;
    tokensUsed: number;
    cost?: number;
}
export interface ProviderAdapter {
    name: string;
    isHealthy(): Promise<boolean>;
    transformRequest(request: ChatCompletionRequest): unknown;
    transformResponse(response: unknown): ChatCompletionResponse;
    transformStreamChunk?(chunk: unknown): ChatCompletionChunk;
    makeRequest(request: ChatCompletionRequest): Promise<ChatCompletionResponse>;
    makeStreamingRequest?(request: ChatCompletionRequest): Promise<NodeJS.ReadableStream>;
    isModelSupported(model: string): boolean;
    isEnabled(): boolean;
    getPriority(): number;
    getMaxTokens(): number;
}
export interface RouterConfig {
    providers: ProviderConfig[];
    defaultProvider: string;
    healthCheckInterval: number;
    metricsEnabled: boolean;
    loggingLevel: 'debug' | 'info' | 'warn' | 'error';
}
export interface ApiError {
    code: string;
    message: string;
    details?: unknown;
    statusCode: number;
}
export declare enum ErrorCodes {
    INVALID_API_KEY = "INVALID_API_KEY",
    QUOTA_EXCEEDED = "QUOTA_EXCEEDED",
    PROVIDER_UNAVAILABLE = "PROVIDER_UNAVAILABLE",
    INVALID_REQUEST = "INVALID_REQUEST",
    INTERNAL_ERROR = "INTERNAL_ERROR",
    MODEL_NOT_SUPPORTED = "MODEL_NOT_SUPPORTED",
    RATE_LIMIT_EXCEEDED = "RATE_LIMIT_EXCEEDED"
}
//# sourceMappingURL=index.d.ts.map
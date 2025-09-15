import { AxiosInstance } from 'axios';
import { ChatCompletionRequest, ChatCompletionResponse, ChatCompletionChunk, ProviderAdapter, ProviderConfig } from '../types';
export declare abstract class BaseProvider implements ProviderAdapter {
    protected client: AxiosInstance;
    protected config: ProviderConfig;
    name: string;
    constructor(config: ProviderConfig);
    abstract isHealthy(): Promise<boolean>;
    abstract transformRequest(request: ChatCompletionRequest): unknown;
    abstract transformResponse(response: unknown): ChatCompletionResponse;
    abstract transformStreamChunk?(chunk: unknown): ChatCompletionChunk;
    makeRequest(request: ChatCompletionRequest): Promise<ChatCompletionResponse>;
    makeStreamingRequest(request: ChatCompletionRequest): Promise<NodeJS.ReadableStream>;
    protected abstract getEndpoint(): string;
    protected getAuthHeaders(): Record<string, string>;
    protected generateId(): string;
    protected getCurrentTimestamp(): number;
    isModelSupported(model: string): boolean;
    getMaxTokens(): number;
    getPriority(): number;
    isEnabled(): boolean;
}
//# sourceMappingURL=BaseProvider.d.ts.map
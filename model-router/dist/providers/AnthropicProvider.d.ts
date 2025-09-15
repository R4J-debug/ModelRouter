import { BaseProvider } from './BaseProvider';
import { ChatCompletionRequest, ChatCompletionResponse, ChatCompletionChunk, ProviderConfig } from '../types';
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
export declare class AnthropicProvider extends BaseProvider {
    constructor(config: ProviderConfig);
    isHealthy(): Promise<boolean>;
    transformRequest(request: ChatCompletionRequest): AnthropicRequest;
    transformResponse(response: unknown): ChatCompletionResponse;
    transformStreamChunk(chunk: unknown): ChatCompletionChunk;
    protected getEndpoint(): string;
    private mapModelName;
    private mapFinishReason;
    isModelSupported(model: string): boolean;
}
export {};
//# sourceMappingURL=AnthropicProvider.d.ts.map
import { BaseProvider } from './BaseProvider';
import { ChatCompletionRequest, ChatCompletionResponse, ChatCompletionChunk, ProviderConfig } from '../types';
interface OpenAIRequest {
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
export declare class OpenAIProvider extends BaseProvider {
    constructor(config: ProviderConfig);
    isHealthy(): Promise<boolean>;
    transformRequest(request: ChatCompletionRequest): OpenAIRequest;
    transformResponse(response: unknown): ChatCompletionResponse;
    transformStreamChunk(chunk: unknown): ChatCompletionChunk;
    protected getEndpoint(): string;
    isModelSupported(model: string): boolean;
}
export {};
//# sourceMappingURL=OpenAIProvider.d.ts.map
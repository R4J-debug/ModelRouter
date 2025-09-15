"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OpenAIProvider = void 0;
const BaseProvider_1 = require("./BaseProvider");
const logger_1 = require("../utils/logger");
class OpenAIProvider extends BaseProvider_1.BaseProvider {
    constructor(config) {
        super(config);
        this.client.defaults.headers.common['Authorization'] = `Bearer ${config.apiKey}`;
        this.client.defaults.headers.common['OpenAI-Organization'] = process.env.OPENAI_ORG_ID || '';
    }
    async isHealthy() {
        try {
            const response = await this.client.get('/v1/models', {
                timeout: 5000,
            });
            return response.status === 200;
        }
        catch (error) {
            logger_1.logger.warn('OpenAI health check failed', {
                provider: this.name,
                error: error instanceof Error ? error.message : 'Unknown error',
            });
            return false;
        }
    }
    transformRequest(request) {
        const openAIRequest = {
            model: request.model,
            messages: request.messages,
        };
        if (request.max_tokens !== undefined)
            openAIRequest.max_tokens = request.max_tokens;
        if (request.temperature !== undefined)
            openAIRequest.temperature = request.temperature;
        if (request.top_p !== undefined)
            openAIRequest.top_p = request.top_p;
        if (request.n !== undefined)
            openAIRequest.n = request.n;
        if (request.stream !== undefined)
            openAIRequest.stream = request.stream;
        if (request.stop !== undefined)
            openAIRequest.stop = request.stop;
        if (request.presence_penalty !== undefined)
            openAIRequest.presence_penalty = request.presence_penalty;
        if (request.frequency_penalty !== undefined)
            openAIRequest.frequency_penalty = request.frequency_penalty;
        if (request.user !== undefined)
            openAIRequest.user = request.user;
        return openAIRequest;
    }
    transformResponse(response) {
        const openAIResponse = response;
        return {
            ...openAIResponse,
            provider: this.name,
        };
    }
    transformStreamChunk(chunk) {
        const openAIChunk = chunk;
        return {
            ...openAIChunk,
            provider: this.name,
        };
    }
    getEndpoint() {
        return '/v1/chat/completions';
    }
    isModelSupported(model) {
        if (this.config.models.includes(model)) {
            return true;
        }
        const modelAliases = {
            'gpt-3.5-turbo': ['gpt-3.5-turbo-0613', 'gpt-3.5-turbo-16k'],
            'gpt-4': ['gpt-4-0613', 'gpt-4-32k'],
        };
        for (const [baseModel, aliases] of Object.entries(modelAliases)) {
            if (this.config.models.includes(baseModel) && aliases.includes(model)) {
                return true;
            }
        }
        return false;
    }
}
exports.OpenAIProvider = OpenAIProvider;
//# sourceMappingURL=OpenAIProvider.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AnthropicProvider = void 0;
const BaseProvider_1 = require("./BaseProvider");
const logger_1 = require("../utils/logger");
class AnthropicProvider extends BaseProvider_1.BaseProvider {
    constructor(config) {
        super(config);
        this.client.defaults.headers.common['x-api-key'] = config.apiKey;
        this.client.defaults.headers.common['anthropic-version'] = '2023-06-01';
    }
    async isHealthy() {
        try {
            const response = await this.client.post('/v1/messages', {
                model: 'claude-3-haiku-20240307',
                max_tokens: 1,
                messages: [{ role: 'user', content: 'ping' }],
            }, {
                timeout: 5000,
            });
            return response.status === 200;
        }
        catch (error) {
            logger_1.logger.warn('Anthropic health check failed', {
                provider: this.name,
                error: error instanceof Error ? error.message : 'Unknown error',
            });
            return false;
        }
    }
    transformRequest(request) {
        let systemMessage = '';
        const messages = request.messages.filter(msg => {
            if (msg.role === 'system') {
                systemMessage = msg.content;
                return false;
            }
            return true;
        });
        const anthropicMessages = messages.map(msg => ({
            role: msg.role,
            content: msg.content,
        }));
        const anthropicRequest = {
            model: this.mapModelName(request.model),
            max_tokens: request.max_tokens || this.config.maxTokens,
            messages: anthropicMessages,
        };
        if (systemMessage) {
            anthropicRequest.system = systemMessage;
        }
        if (request.temperature !== undefined) {
            anthropicRequest.temperature = request.temperature;
        }
        if (request.top_p !== undefined) {
            anthropicRequest.top_p = request.top_p;
        }
        if (request.stop) {
            anthropicRequest.stop_sequences = Array.isArray(request.stop) ? request.stop : [request.stop];
        }
        return anthropicRequest;
    }
    transformResponse(response) {
        const anthropicResponse = response;
        const content = anthropicResponse.content
            .filter(item => item.type === 'text')
            .map(item => item.text)
            .join('');
        const finishReason = this.mapFinishReason(anthropicResponse.stop_reason);
        return {
            id: anthropicResponse.id,
            object: 'chat.completion',
            created: this.getCurrentTimestamp(),
            model: anthropicResponse.model,
            choices: [{
                    index: 0,
                    message: {
                        role: 'assistant',
                        content,
                    },
                    finish_reason: finishReason,
                }],
            usage: {
                prompt_tokens: anthropicResponse.usage.input_tokens,
                completion_tokens: anthropicResponse.usage.output_tokens,
                total_tokens: anthropicResponse.usage.input_tokens + anthropicResponse.usage.output_tokens,
            },
            provider: this.name,
        };
    }
    transformStreamChunk(chunk) {
        const anthropicChunk = chunk;
        return {
            id: anthropicChunk.id || 'chatcmpl-' + Date.now(),
            object: 'chat.completion.chunk',
            created: Math.floor(Date.now() / 1000),
            model: anthropicChunk.model || 'claude-3-sonnet',
            choices: [{
                    index: 0,
                    delta: {
                        role: 'assistant',
                        content: anthropicChunk.delta?.text || '',
                    },
                    finish_reason: anthropicChunk.stop_reason ? this.mapFinishReason(anthropicChunk.stop_reason) : null,
                }],
            provider: this.name,
        };
    }
    getEndpoint() {
        return '/v1/messages';
    }
    mapModelName(model) {
        const modelMap = {
            'claude-3-sonnet': 'claude-3-sonnet-20240229',
            'claude-3-opus': 'claude-3-opus-20240229',
            'claude-3-haiku': 'claude-3-haiku-20240307',
        };
        return modelMap[model] || model;
    }
    mapFinishReason(stopReason) {
        switch (stopReason) {
            case 'end_turn':
            case 'stop_sequence':
                return 'stop';
            case 'max_tokens':
                return 'length';
            default:
                return null;
        }
    }
    isModelSupported(model) {
        if (this.config.models.includes(model)) {
            return true;
        }
        const modelAliases = {
            'claude-3-sonnet-20240229': ['claude-3-sonnet'],
            'claude-3-opus-20240229': ['claude-3-opus'],
            'claude-3-haiku-20240307': ['claude-3-haiku'],
        };
        for (const [baseModel, aliases] of Object.entries(modelAliases)) {
            if (this.config.models.includes(baseModel) && aliases.includes(model)) {
                return true;
            }
        }
        return false;
    }
}
exports.AnthropicProvider = AnthropicProvider;
//# sourceMappingURL=AnthropicProvider.js.map
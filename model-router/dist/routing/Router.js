"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Router = void 0;
const types_1 = require("../types");
const logger_1 = require("../utils/logger");
const uuid_1 = require("uuid");
const stream_1 = require("stream");
class Router {
    constructor(providers, configManager, healthMonitor, metricsCollector) {
        this.providers = new Map();
        this.configManager = configManager;
        this.healthMonitor = healthMonitor;
        this.metricsCollector = metricsCollector;
        providers.forEach(provider => {
            this.providers.set(provider.name, provider);
        });
        logger_1.logger.info('Router initialized', {
            providersCount: this.providers.size,
            providers: Array.from(this.providers.keys())
        });
    }
    async routeRequest(request, tenantConfig, requestId = (0, uuid_1.v4)()) {
        const requestLogger = (0, logger_1.createRequestLogger)(requestId, tenantConfig.id);
        const startTime = new Date();
        requestLogger.info('Routing request', {
            model: request.model,
            strategy: tenantConfig.routingPolicy.strategy,
            allowedProviders: tenantConfig.allowedProviders,
        });
        try {
            const candidateProviders = this.getCandidateProviders(request, tenantConfig);
            if (candidateProviders.length === 0) {
                throw this.createError(types_1.ErrorCodes.MODEL_NOT_SUPPORTED, `No providers available for model: ${request.model}`, 400);
            }
            const sortedProviders = this.sortProvidersByStrategy(candidateProviders, tenantConfig.routingPolicy.strategy);
            let lastError = null;
            let attempts = 0;
            const maxRetries = tenantConfig.routingPolicy.maxRetries || 3;
            for (const provider of sortedProviders) {
                if (attempts >= maxRetries) {
                    break;
                }
                attempts++;
                try {
                    requestLogger.info('Attempting request with provider', {
                        provider: provider.name,
                        attempt: attempts,
                        maxRetries,
                    });
                    const response = await provider.makeRequest(request);
                    this.recordRequest({
                        requestId,
                        tenantId: tenantConfig.id,
                        provider: provider.name,
                        model: request.model,
                        startTime,
                        endTime: new Date(),
                        latency: Date.now() - startTime.getTime(),
                        success: true,
                        tokensUsed: response.usage.total_tokens,
                    });
                    if (response.routing_info) {
                        response.routing_info.attempts = attempts;
                    }
                    requestLogger.info('Request completed successfully', {
                        provider: provider.name,
                        latency: Date.now() - startTime.getTime(),
                        attempts,
                    });
                    return response;
                }
                catch (error) {
                    lastError = error;
                    requestLogger.warn('Provider request failed', {
                        provider: provider.name,
                        attempt: attempts,
                        error: lastError.message,
                    });
                    this.recordRequest({
                        requestId,
                        tenantId: tenantConfig.id,
                        provider: provider.name,
                        model: request.model,
                        startTime,
                        endTime: new Date(),
                        latency: Date.now() - startTime.getTime(),
                        success: false,
                        error: lastError.message,
                        tokensUsed: 0,
                    });
                    this.healthMonitor.recordFailure(provider.name);
                    if (!tenantConfig.routingPolicy.failoverEnabled) {
                        break;
                    }
                }
            }
            throw this.createError(types_1.ErrorCodes.PROVIDER_UNAVAILABLE, `All providers failed. Last error: ${lastError?.message || 'Unknown error'}`, 503);
        }
        catch (error) {
            requestLogger.error('Request routing failed', {
                error: error instanceof Error ? error.message : 'Unknown error',
                latency: Date.now() - startTime.getTime(),
            });
            if (error instanceof Error && 'statusCode' in error) {
                throw error;
            }
            throw this.createError(types_1.ErrorCodes.INTERNAL_ERROR, 'Internal routing error', 500);
        }
    }
    getCandidateProviders(request, tenantConfig) {
        const candidates = [];
        for (const providerName of tenantConfig.allowedProviders) {
            const provider = this.providers.get(providerName);
            if (!provider) {
                logger_1.logger.warn('Provider not found', { provider: providerName });
                continue;
            }
            if (!provider.isEnabled()) {
                continue;
            }
            if (!provider.isModelSupported(request.model)) {
                continue;
            }
            const health = this.healthMonitor.getHealth(providerName);
            if (!health.healthy) {
                logger_1.logger.debug('Skipping unhealthy provider', {
                    provider: providerName,
                    consecutiveFailures: health.consecutiveFailures
                });
                continue;
            }
            candidates.push(provider);
        }
        return candidates;
    }
    sortProvidersByStrategy(providers, strategy) {
        switch (strategy) {
            case 'round_robin':
                return this.sortByRoundRobin(providers);
            case 'least_latency':
                return this.sortByLatency(providers);
            case 'lowest_cost':
                return this.sortByCost(providers);
            case 'custom':
                return this.sortByCustomRules(providers);
            default:
                logger_1.logger.warn('Unknown routing strategy, using priority', { strategy });
                return this.sortByPriority(providers);
        }
    }
    sortByRoundRobin(providers) {
        const index = Date.now() % providers.length;
        return [...providers.slice(index), ...providers.slice(0, index)];
    }
    sortByLatency(providers) {
        return providers.sort((a, b) => {
            const healthA = this.healthMonitor.getHealth(a.name);
            const healthB = this.healthMonitor.getHealth(b.name);
            if (healthA.healthy !== healthB.healthy) {
                return healthA.healthy ? -1 : 1;
            }
            return healthA.latency - healthB.latency;
        });
    }
    sortByCost(providers) {
        return this.sortByPriority(providers);
    }
    sortByPriority(providers) {
        return providers.sort((a, b) => a.getPriority() - b.getPriority());
    }
    sortByCustomRules(providers) {
        return this.sortByPriority(providers);
    }
    recordRequest(metrics) {
        try {
            this.metricsCollector.recordRequest(metrics);
        }
        catch (error) {
            logger_1.logger.error('Failed to record request metrics', { error });
        }
    }
    createError(code, message, statusCode) {
        return {
            code,
            message,
            statusCode,
        };
    }
    async streamRequest(request, tenantConfig, requestId = (0, uuid_1.v4)()) {
        const requestLogger = (0, logger_1.createRequestLogger)(requestId, tenantConfig.id);
        const startTime = new Date();
        requestLogger.info('Streaming request', {
            model: request.model,
            strategy: tenantConfig.routingPolicy.strategy,
            allowedProviders: tenantConfig.allowedProviders,
        });
        try {
            const candidates = this.getCandidateProviders(request, tenantConfig);
            if (candidates.length === 0) {
                throw this.createError(types_1.ErrorCodes.PROVIDER_UNAVAILABLE, 'No available providers for this request', 503);
            }
            const sortedProviders = this.sortProvidersByStrategy(candidates, tenantConfig.routingPolicy.strategy);
            let lastError = null;
            let attempts = 0;
            const maxRetries = tenantConfig.routingPolicy.maxRetries || 3;
            for (const provider of sortedProviders) {
                if (attempts >= maxRetries) {
                    break;
                }
                attempts++;
                try {
                    requestLogger.info('Attempting streaming request with provider', {
                        provider: provider.name,
                        attempt: attempts,
                        maxRetries,
                    });
                    if (!provider.makeStreamingRequest) {
                        requestLogger.warn('Provider does not support streaming, falling back to regular request', {
                            provider: provider.name,
                        });
                        const response = await provider.makeRequest(request);
                        return this.createSimulatedStream(response, provider);
                    }
                    const stream = await provider.makeStreamingRequest(request);
                    this.recordRequest({
                        requestId,
                        tenantId: tenantConfig.id,
                        provider: provider.name,
                        model: request.model,
                        startTime,
                        endTime: new Date(),
                        latency: Date.now() - startTime.getTime(),
                        success: true,
                        tokensUsed: 0,
                    });
                    requestLogger.info('Streaming request initiated successfully', {
                        provider: provider.name,
                        attempts,
                    });
                    return stream;
                }
                catch (error) {
                    lastError = error;
                    requestLogger.warn('Provider streaming failed, trying next', {
                        provider: provider.name,
                        error: lastError.message,
                        attempt: attempts,
                    });
                    this.recordRequest({
                        requestId,
                        tenantId: tenantConfig.id,
                        provider: provider.name,
                        model: request.model,
                        startTime,
                        endTime: new Date(),
                        latency: Date.now() - startTime.getTime(),
                        success: false,
                        error: lastError.message,
                        tokensUsed: 0,
                    });
                    if (!tenantConfig.routingPolicy.failoverEnabled) {
                        break;
                    }
                }
            }
            throw this.createError(types_1.ErrorCodes.PROVIDER_UNAVAILABLE, `All providers failed for streaming. Last error: ${lastError?.message || 'Unknown error'}`, 503);
        }
        catch (error) {
            requestLogger.error('Streaming request routing failed', {
                error: error instanceof Error ? error.message : 'Unknown error',
                latency: Date.now() - startTime.getTime(),
            });
            if (error instanceof Error && 'statusCode' in error) {
                throw error;
            }
            throw this.createError(types_1.ErrorCodes.INTERNAL_ERROR, 'Internal streaming routing error', 500);
        }
    }
    createSimulatedStream(response, provider) {
        const content = response.choices[0]?.message?.content || '';
        const chunks = content.split(' ');
        let chunkIndex = 0;
        const streamId = response.id;
        return new stream_1.Readable({
            read() {
                if (chunkIndex < chunks.length) {
                    const chunk = {
                        id: streamId,
                        object: 'chat.completion.chunk',
                        created: response.created,
                        model: response.model,
                        choices: [{
                                index: 0,
                                delta: {
                                    content: chunks[chunkIndex] + (chunkIndex < chunks.length - 1 ? ' ' : ''),
                                },
                                finish_reason: chunkIndex === chunks.length - 1 ? 'stop' : null,
                            }],
                        provider: provider.name,
                    };
                    this.push(`data: ${JSON.stringify(chunk)}\n\n`);
                    chunkIndex++;
                }
                else {
                    this.push('data: [DONE]\n\n');
                    this.push(null);
                }
            }
        });
    }
    addProvider(provider) {
        this.providers.set(provider.name, provider);
        logger_1.logger.info('Provider added to router', { provider: provider.name });
    }
    removeProvider(providerName) {
        this.providers.delete(providerName);
        logger_1.logger.info('Provider removed from router', { provider: providerName });
    }
    getProviders() {
        return Array.from(this.providers.keys());
    }
    getHealthyProviders() {
        return Array.from(this.providers.keys()).filter(name => {
            const health = this.healthMonitor.getHealth(name);
            return health.healthy;
        });
    }
}
exports.Router = Router;
//# sourceMappingURL=Router.js.map
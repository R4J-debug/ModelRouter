"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BaseProvider = void 0;
const axios_1 = __importDefault(require("axios"));
const logger_1 = require("../utils/logger");
const uuid_1 = require("uuid");
class BaseProvider {
    constructor(config) {
        this.config = config;
        this.name = config.name;
        this.client = axios_1.default.create({
            baseURL: config.baseUrl,
            timeout: parseInt(process.env.PROVIDER_TIMEOUT_MS || '10000'),
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'ModelRouter/1.0.0',
            },
        });
        this.client.interceptors.request.use((config) => {
            logger_1.logger.debug('Making request to provider', {
                provider: this.name,
                url: config.url,
                method: config.method,
            });
            return config;
        }, (error) => {
            logger_1.logger.error('Request interceptor error', { provider: this.name, error });
            return Promise.reject(error);
        });
        this.client.interceptors.response.use((response) => {
            logger_1.logger.debug('Received response from provider', {
                provider: this.name,
                status: response.status,
                duration: Date.now() - response.config.startTime,
            });
            return response;
        }, (error) => {
            logger_1.logger.error('Provider request failed', {
                provider: this.name,
                error: error.message,
                status: error.response?.status,
                statusText: error.response?.statusText,
            });
            return Promise.reject(error);
        });
    }
    async makeRequest(request) {
        try {
            const startTime = Date.now();
            const transformedRequest = this.transformRequest(request);
            const requestConfig = {
                startTime,
            };
            const response = await this.client.post(this.getEndpoint(), transformedRequest, requestConfig);
            const transformedResponse = this.transformResponse(response.data);
            transformedResponse.routing_info = {
                selected_provider: this.name,
                latency_ms: Date.now() - startTime,
                attempts: 1,
            };
            return transformedResponse;
        }
        catch (error) {
            logger_1.logger.error('Provider request failed', {
                provider: this.name,
                model: request.model,
                error: error instanceof Error ? error.message : 'Unknown error',
            });
            throw error;
        }
    }
    async makeStreamingRequest(request) {
        try {
            const transformedRequest = this.transformRequest(request);
            const response = await this.client.post(this.getEndpoint(), transformedRequest, {
                responseType: 'stream',
                headers: {
                    'Accept': 'text/event-stream',
                    'Cache-Control': 'no-cache',
                },
            });
            return response.data;
        }
        catch (error) {
            logger_1.logger.error('Provider streaming request failed', {
                provider: this.name,
                model: request.model,
                error: error instanceof Error ? error.message : 'Unknown error',
            });
            throw error;
        }
    }
    getAuthHeaders() {
        return {
            'Authorization': `Bearer ${this.config.apiKey}`,
        };
    }
    generateId() {
        return `chatcmpl-${(0, uuid_1.v4)().replace(/-/g, '')}`;
    }
    getCurrentTimestamp() {
        return Math.floor(Date.now() / 1000);
    }
    isModelSupported(model) {
        return this.config.models.includes(model);
    }
    getMaxTokens() {
        return this.config.maxTokens;
    }
    getPriority() {
        return this.config.priority;
    }
    isEnabled() {
        return this.config.enabled;
    }
}
exports.BaseProvider = BaseProvider;
//# sourceMappingURL=BaseProvider.js.map
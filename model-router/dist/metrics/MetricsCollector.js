"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.MetricsCollector = void 0;
const client = __importStar(require("prom-client"));
const logger_1 = require("../utils/logger");
class MetricsCollector {
    constructor() {
        this.register = new client.Registry();
        client.collectDefaultMetrics({ register: this.register });
        this.initializeMetrics();
        logger_1.logger.info('Metrics collector initialized');
    }
    initializeMetrics() {
        this.requestCounter = new client.Counter({
            name: 'model_router_requests_total',
            help: 'Total number of requests',
            labelNames: ['tenant_id', 'provider', 'model', 'status'],
            registers: [this.register],
        });
        this.requestDuration = new client.Histogram({
            name: 'model_router_request_duration_seconds',
            help: 'Request duration in seconds',
            labelNames: ['tenant_id', 'provider', 'model'],
            buckets: [0.1, 0.5, 1.0, 2.0, 5.0, 10.0, 30.0],
            registers: [this.register],
        });
        this.requestErrors = new client.Counter({
            name: 'model_router_errors_total',
            help: 'Total number of errors',
            labelNames: ['tenant_id', 'provider', 'model', 'error_type'],
            registers: [this.register],
        });
        this.tokensUsed = new client.Counter({
            name: 'model_router_tokens_total',
            help: 'Total number of tokens used',
            labelNames: ['tenant_id', 'provider', 'model', 'type'],
            registers: [this.register],
        });
        this.providerHealthGauge = new client.Gauge({
            name: 'model_router_provider_health',
            help: 'Provider health status (1 = healthy, 0 = unhealthy)',
            labelNames: ['provider'],
            registers: [this.register],
        });
        this.providerLatencyGauge = new client.Gauge({
            name: 'model_router_provider_latency_seconds',
            help: 'Provider latency in seconds',
            labelNames: ['provider'],
            registers: [this.register],
        });
        this.tenantQuotaGauge = new client.Gauge({
            name: 'model_router_tenant_quota_usage',
            help: 'Tenant quota usage percentage',
            labelNames: ['tenant_id', 'quota_type'],
            registers: [this.register],
        });
        this.activeConnections = new client.Gauge({
            name: 'model_router_active_connections',
            help: 'Number of active connections',
            registers: [this.register],
        });
    }
    recordRequest(metrics) {
        try {
            const labels = {
                tenant_id: metrics.tenantId,
                provider: metrics.provider,
                model: metrics.model,
            };
            this.requestCounter
                .labels({
                ...labels,
                status: metrics.success ? 'success' : 'error',
            })
                .inc();
            if (metrics.latency !== undefined) {
                this.requestDuration
                    .labels(labels)
                    .observe(metrics.latency / 1000);
            }
            if (!metrics.success && metrics.error) {
                this.requestErrors
                    .labels({
                    ...labels,
                    error_type: this.categorizeError(metrics.error),
                })
                    .inc();
            }
            if (metrics.tokensUsed > 0) {
                this.tokensUsed
                    .labels({
                    ...labels,
                    type: 'total',
                })
                    .inc(metrics.tokensUsed);
            }
            logger_1.logger.debug('Request metrics recorded', {
                requestId: metrics.requestId,
                tenant: metrics.tenantId,
                provider: metrics.provider,
                success: metrics.success,
                tokens: metrics.tokensUsed,
            });
        }
        catch (error) {
            logger_1.logger.error('Failed to record request metrics', { error, metrics });
        }
    }
    categorizeError(error) {
        const errorLower = error.toLowerCase();
        if (errorLower.includes('timeout'))
            return 'timeout';
        if (errorLower.includes('rate limit'))
            return 'rate_limit';
        if (errorLower.includes('quota'))
            return 'quota_exceeded';
        if (errorLower.includes('auth'))
            return 'authentication';
        if (errorLower.includes('permission'))
            return 'authorization';
        if (errorLower.includes('model'))
            return 'model_error';
        if (errorLower.includes('network'))
            return 'network';
        return 'unknown';
    }
    updateProviderHealth(provider, healthy, latency) {
        try {
            this.providerHealthGauge
                .labels({ provider })
                .set(healthy ? 1 : 0);
            this.providerLatencyGauge
                .labels({ provider })
                .set(latency / 1000);
        }
        catch (error) {
            logger_1.logger.error('Failed to update provider health metrics', { error, provider });
        }
    }
    updateTenantQuota(tenantId, quotaType, usagePercentage) {
        try {
            this.tenantQuotaGauge
                .labels({
                tenant_id: tenantId,
                quota_type: quotaType,
            })
                .set(usagePercentage);
        }
        catch (error) {
            logger_1.logger.error('Failed to update tenant quota metrics', { error, tenantId, quotaType });
        }
    }
    setActiveConnections(count) {
        try {
            this.activeConnections.set(count);
        }
        catch (error) {
            logger_1.logger.error('Failed to set active connections metric', { error });
        }
    }
    incrementActiveConnections() {
        try {
            this.activeConnections.inc();
        }
        catch (error) {
            logger_1.logger.error('Failed to increment active connections', { error });
        }
    }
    decrementActiveConnections() {
        try {
            this.activeConnections.dec();
        }
        catch (error) {
            logger_1.logger.error('Failed to decrement active connections', { error });
        }
    }
    async getMetrics() {
        try {
            return await this.register.metrics();
        }
        catch (error) {
            logger_1.logger.error('Failed to get metrics', { error });
            return '';
        }
    }
    getRegister() {
        return this.register;
    }
    clearMetrics() {
        try {
            this.register.clear();
            logger_1.logger.info('Metrics cleared');
        }
        catch (error) {
            logger_1.logger.error('Failed to clear metrics', { error });
        }
    }
    recordProviderSwitch(fromProvider, toProvider, reason) {
        try {
            const switchCounter = this.register.getSingleMetric('model_router_provider_switches_total') ||
                new client.Counter({
                    name: 'model_router_provider_switches_total',
                    help: 'Total number of provider switches',
                    labelNames: ['from_provider', 'to_provider', 'reason'],
                    registers: [this.register],
                });
            switchCounter
                .labels({
                from_provider: fromProvider,
                to_provider: toProvider,
                reason,
            })
                .inc();
        }
        catch (error) {
            logger_1.logger.error('Failed to record provider switch', { error });
        }
    }
    recordCacheHit(tenantId, provider, hit) {
        try {
            const cacheCounter = this.register.getSingleMetric('model_router_cache_total') ||
                new client.Counter({
                    name: 'model_router_cache_total',
                    help: 'Total number of cache operations',
                    labelNames: ['tenant_id', 'provider', 'result'],
                    registers: [this.register],
                });
            cacheCounter
                .labels({
                tenant_id: tenantId,
                provider,
                result: hit ? 'hit' : 'miss',
            })
                .inc();
        }
        catch (error) {
            logger_1.logger.error('Failed to record cache metric', { error });
        }
    }
    async getStatistics() {
        try {
            const metrics = await this.getMetrics();
            const lines = metrics.split('\n');
            let totalRequests = 0;
            let successfulRequests = 0;
            for (const line of lines) {
                if (line.startsWith('model_router_requests_total{')) {
                    const match = line.match(/model_router_requests_total\{.*status="(\w+)".*\}\s+(\d+)/);
                    if (match) {
                        const [, status, count] = match;
                        if (count !== undefined) {
                            const requestCount = parseInt(count, 10);
                            totalRequests += requestCount;
                            if (status === 'success') {
                                successfulRequests += requestCount;
                            }
                        }
                    }
                }
            }
            return {
                totalRequests,
                successRate: totalRequests > 0 ? successfulRequests / totalRequests : 0,
                averageLatency: 0,
                errorRate: totalRequests > 0 ? (totalRequests - successfulRequests) / totalRequests : 0,
            };
        }
        catch (error) {
            logger_1.logger.error('Failed to get statistics', { error });
            return {
                totalRequests: 0,
                successRate: 0,
                averageLatency: 0,
                errorRate: 0,
            };
        }
    }
}
exports.MetricsCollector = MetricsCollector;
//# sourceMappingURL=MetricsCollector.js.map
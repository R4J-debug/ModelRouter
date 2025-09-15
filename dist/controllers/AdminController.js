"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminController = void 0;
const logger_1 = require("../utils/logger");
class AdminController {
    constructor(configManager, healthMonitor, metricsCollector, quotaMiddleware) {
        this.getProviders = (req, res) => {
            try {
                const routerConfig = this.configManager.getRouterConfig();
                const healthStatuses = this.healthMonitor.getAllHealthStatuses();
                const providers = routerConfig.providers.map(provider => {
                    const health = healthStatuses.find(h => h.provider === provider.name);
                    return {
                        name: provider.name,
                        type: provider.type,
                        enabled: provider.enabled,
                        priority: provider.priority,
                        models: provider.models,
                        maxTokens: provider.maxTokens,
                        health: health ? {
                            healthy: health.healthy,
                            latency: health.latency,
                            lastChecked: health.lastChecked,
                            errorRate: health.errorRate,
                            consecutiveFailures: health.consecutiveFailures,
                        } : null,
                        rateLimit: provider.rateLimit,
                    };
                });
                res.json({
                    providers,
                    total: providers.length,
                    enabled: providers.filter(p => p.enabled).length,
                    healthy: providers.filter(p => p.health?.healthy).length,
                });
            }
            catch (error) {
                logger_1.logger.error('Failed to get providers', { error });
                res.status(500).json({
                    error: 'Failed to retrieve providers',
                });
            }
        };
        this.getTenants = (req, res) => {
            try {
                const tenants = this.configManager.getAllTenantConfigs();
                const tenantsWithUsage = tenants.map(tenant => {
                    const quotaUsage = this.quotaMiddleware.getQuotaUsage(tenant.id);
                    return {
                        id: tenant.id,
                        name: tenant.name,
                        enabled: tenant.enabled,
                        allowedProviders: tenant.allowedProviders,
                        quotas: tenant.quotas,
                        routingPolicy: tenant.routingPolicy,
                        usage: quotaUsage,
                    };
                });
                res.json({
                    tenants: tenantsWithUsage,
                    total: tenantsWithUsage.length,
                    enabled: tenantsWithUsage.filter(t => t.enabled).length,
                });
            }
            catch (error) {
                logger_1.logger.error('Failed to get tenants', { error });
                res.status(500).json({
                    error: 'Failed to retrieve tenants',
                });
            }
        };
        this.getDetailedHealth = (req, res) => {
            try {
                const healthStatuses = this.healthMonitor.getAllHealthStatuses();
                const stats = this.healthMonitor.getStatistics();
                res.json({
                    overall: {
                        healthy: stats.healthyProviders === stats.totalProviders && stats.totalProviders > 0,
                        statistics: stats,
                    },
                    providers: healthStatuses.map(health => ({
                        name: health.provider,
                        healthy: health.healthy,
                        latency: health.latency,
                        lastChecked: health.lastChecked,
                        errorRate: health.errorRate,
                        consecutiveFailures: health.consecutiveFailures,
                    })),
                    timestamp: new Date().toISOString(),
                });
            }
            catch (error) {
                logger_1.logger.error('Failed to get detailed health', { error });
                res.status(500).json({
                    error: 'Failed to retrieve health information',
                });
            }
        };
        this.getStatistics = async (req, res) => {
            try {
                const metricsStats = await this.metricsCollector.getStatistics();
                const healthStats = this.healthMonitor.getStatistics();
                const tenants = this.configManager.getAllTenantConfigs();
                const tenantStats = tenants.map(tenant => {
                    const usage = this.quotaMiddleware.getQuotaUsage(tenant.id);
                    return {
                        tenantId: tenant.id,
                        name: tenant.name,
                        enabled: tenant.enabled,
                        usage,
                    };
                });
                res.json({
                    requests: {
                        total: metricsStats.totalRequests,
                        successRate: metricsStats.successRate,
                        errorRate: metricsStats.errorRate,
                        averageLatency: metricsStats.averageLatency,
                    },
                    providers: {
                        total: healthStats.totalProviders,
                        healthy: healthStats.healthyProviders,
                        averageLatency: healthStats.averageLatency,
                        averageErrorRate: healthStats.averageErrorRate,
                    },
                    tenants: {
                        total: tenantStats.length,
                        enabled: tenantStats.filter(t => t.enabled).length,
                        usage: tenantStats,
                    },
                    system: {
                        uptime: process.uptime(),
                        memory: process.memoryUsage(),
                        nodeVersion: process.version,
                    },
                    timestamp: new Date().toISOString(),
                });
            }
            catch (error) {
                logger_1.logger.error('Failed to get statistics', { error });
                res.status(500).json({
                    error: 'Failed to retrieve statistics',
                });
            }
        };
        this.getModels = (req, res) => {
            try {
                const tenantConfig = req.tenantConfig;
                const routerConfig = this.configManager.getRouterConfig();
                const availableModels = [];
                for (const providerName of tenantConfig.allowedProviders) {
                    const provider = routerConfig.providers.find(p => p.name === providerName);
                    if (provider && provider.enabled) {
                        for (const model of provider.models) {
                            availableModels.push({
                                id: model,
                                object: 'model',
                                created: 1640995200,
                                owned_by: provider.name,
                                provider: provider.name,
                            });
                        }
                    }
                }
                res.json({
                    object: 'list',
                    data: availableModels,
                });
            }
            catch (error) {
                logger_1.logger.error('Failed to get models', { error });
                res.status(500).json({
                    error: 'Failed to retrieve models',
                });
            }
        };
        this.configManager = configManager;
        this.healthMonitor = healthMonitor;
        this.metricsCollector = metricsCollector;
        this.quotaMiddleware = quotaMiddleware;
    }
}
exports.AdminController = AdminController;
//# sourceMappingURL=AdminController.js.map
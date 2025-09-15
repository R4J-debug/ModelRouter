"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HealthMonitor = void 0;
const logger_1 = require("../utils/logger");
const node_cron_1 = __importDefault(require("node-cron"));
class HealthMonitor {
    constructor(providers, healthCheckInterval = 30000) {
        this.healthStatus = new Map();
        this.providers = new Map();
        this.maxConsecutiveFailures = 3;
        this.healthCheckJob = null;
        this.healthCheckInterval = healthCheckInterval;
        providers.forEach(provider => {
            this.providers.set(provider.name, provider);
            this.healthStatus.set(provider.name, {
                provider: provider.name,
                healthy: true,
                latency: 0,
                lastChecked: new Date(),
                errorRate: 0,
                consecutiveFailures: 0,
            });
        });
        this.startHealthChecks();
        logger_1.logger.info('Health monitor initialized', {
            providersCount: this.providers.size,
            checkInterval: this.healthCheckInterval
        });
    }
    startHealthChecks() {
        const intervalSeconds = Math.floor(this.healthCheckInterval / 1000);
        const cronExpression = `*/${intervalSeconds} * * * * *`;
        this.healthCheckJob = node_cron_1.default.schedule(cronExpression, async () => {
            await this.performHealthChecks();
        });
        logger_1.logger.info('Health check scheduler started', { cronExpression });
    }
    async performHealthChecks() {
        const healthCheckPromises = Array.from(this.providers.values()).map(provider => this.checkProviderHealth(provider));
        await Promise.allSettled(healthCheckPromises);
    }
    async checkProviderHealth(provider) {
        const startTime = Date.now();
        let isHealthy = false;
        let error;
        try {
            isHealthy = await provider.isHealthy();
        }
        catch (err) {
            error = err instanceof Error ? err.message : 'Unknown error';
            isHealthy = false;
        }
        const latency = Date.now() - startTime;
        const currentHealth = this.healthStatus.get(provider.name);
        if (!currentHealth) {
            logger_1.logger.error('Health status not found for provider', { provider: provider.name });
            return;
        }
        const newHealth = {
            ...currentHealth,
            healthy: isHealthy,
            latency: this.calculateMovingAverage(currentHealth.latency, latency),
            lastChecked: new Date(),
            consecutiveFailures: isHealthy ? 0 : currentHealth.consecutiveFailures + 1,
            errorRate: this.calculateErrorRate(currentHealth.errorRate, isHealthy),
        };
        if (newHealth.consecutiveFailures >= this.maxConsecutiveFailures) {
            newHealth.healthy = false;
        }
        this.healthStatus.set(provider.name, newHealth);
        if (currentHealth.healthy !== newHealth.healthy) {
            logger_1.logger.warn('Provider health status changed', {
                provider: provider.name,
                healthy: newHealth.healthy,
                consecutiveFailures: newHealth.consecutiveFailures,
                latency,
                error,
            });
        }
        else {
            logger_1.logger.debug('Health check completed', {
                provider: provider.name,
                healthy: newHealth.healthy,
                latency,
            });
        }
    }
    calculateMovingAverage(currentAvg, newValue) {
        const alpha = 0.3;
        return Math.round(alpha * newValue + (1 - alpha) * currentAvg);
    }
    calculateErrorRate(currentRate, success) {
        const alpha = 0.1;
        const errorValue = success ? 0 : 1;
        return Math.min(1, Math.max(0, alpha * errorValue + (1 - alpha) * currentRate));
    }
    getHealth(providerName) {
        const health = this.healthStatus.get(providerName);
        if (!health) {
            throw new Error(`Provider health not found: ${providerName}`);
        }
        return health;
    }
    getAllHealthStatuses() {
        return Array.from(this.healthStatus.values());
    }
    getHealthyProviders() {
        return Array.from(this.healthStatus.entries())
            .filter(([, health]) => health.healthy)
            .map(([name]) => name);
    }
    getUnhealthyProviders() {
        return Array.from(this.healthStatus.entries())
            .filter(([, health]) => !health.healthy)
            .map(([name]) => name);
    }
    recordFailure(providerName) {
        const health = this.healthStatus.get(providerName);
        if (!health) {
            logger_1.logger.error('Cannot record failure for unknown provider', { provider: providerName });
            return;
        }
        const updatedHealth = {
            ...health,
            consecutiveFailures: health.consecutiveFailures + 1,
            errorRate: this.calculateErrorRate(health.errorRate, false),
        };
        if (updatedHealth.consecutiveFailures >= this.maxConsecutiveFailures) {
            updatedHealth.healthy = false;
            logger_1.logger.warn('Provider marked as unhealthy due to consecutive failures', {
                provider: providerName,
                consecutiveFailures: updatedHealth.consecutiveFailures,
            });
        }
        this.healthStatus.set(providerName, updatedHealth);
    }
    recordSuccess(providerName, latency) {
        const health = this.healthStatus.get(providerName);
        if (!health) {
            logger_1.logger.error('Cannot record success for unknown provider', { provider: providerName });
            return;
        }
        const updatedHealth = {
            ...health,
            healthy: true,
            latency: this.calculateMovingAverage(health.latency, latency),
            consecutiveFailures: 0,
            errorRate: this.calculateErrorRate(health.errorRate, true),
        };
        this.healthStatus.set(providerName, updatedHealth);
    }
    forceHealthCheck(providerName) {
        if (providerName) {
            const provider = this.providers.get(providerName);
            if (!provider) {
                throw new Error(`Provider not found: ${providerName}`);
            }
            return this.checkProviderHealth(provider);
        }
        else {
            return this.performHealthChecks();
        }
    }
    addProvider(provider) {
        this.providers.set(provider.name, provider);
        this.healthStatus.set(provider.name, {
            provider: provider.name,
            healthy: true,
            latency: 0,
            lastChecked: new Date(),
            errorRate: 0,
            consecutiveFailures: 0,
        });
        logger_1.logger.info('Provider added to health monitor', { provider: provider.name });
    }
    removeProvider(providerName) {
        this.providers.delete(providerName);
        this.healthStatus.delete(providerName);
        logger_1.logger.info('Provider removed from health monitor', { provider: providerName });
    }
    stop() {
        if (this.healthCheckJob) {
            this.healthCheckJob.stop();
            this.healthCheckJob = null;
            logger_1.logger.info('Health monitor stopped');
        }
    }
    getStatistics() {
        const allHealth = Array.from(this.healthStatus.values());
        return {
            totalProviders: allHealth.length,
            healthyProviders: allHealth.filter(h => h.healthy).length,
            averageLatency: allHealth.reduce((sum, h) => sum + h.latency, 0) / allHealth.length || 0,
            averageErrorRate: allHealth.reduce((sum, h) => sum + h.errorRate, 0) / allHealth.length || 0,
        };
    }
}
exports.HealthMonitor = HealthMonitor;
//# sourceMappingURL=HealthMonitor.js.map
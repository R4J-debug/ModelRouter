"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HealthController = void 0;
class HealthController {
    constructor(healthMonitor) {
        this.getHealth = (req, res) => {
            try {
                const healthyProviders = this.healthMonitor.getHealthyProviders();
                const unhealthyProviders = this.healthMonitor.getUnhealthyProviders();
                const stats = this.healthMonitor.getStatistics();
                const overallHealth = unhealthyProviders.length === 0 && healthyProviders.length > 0;
                res.json({
                    status: overallHealth ? 'healthy' : 'unhealthy',
                    timestamp: new Date().toISOString(),
                    version: '1.0.0',
                    providers: {
                        healthy: healthyProviders,
                        unhealthy: unhealthyProviders,
                        total: stats.totalProviders,
                    },
                    statistics: stats,
                });
            }
            catch (error) {
                res.status(500).json({
                    status: 'error',
                    timestamp: new Date().toISOString(),
                    error: 'Failed to get health status',
                });
            }
        };
        this.healthMonitor = healthMonitor;
    }
}
exports.HealthController = HealthController;
//# sourceMappingURL=HealthController.js.map
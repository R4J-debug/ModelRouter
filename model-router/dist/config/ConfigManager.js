"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConfigManager = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const js_yaml_1 = __importDefault(require("js-yaml"));
const logger_1 = require("../utils/logger");
class ConfigManager {
    constructor() {
        this.tenantConfigs = new Map();
        this.configPath = process.env.TENANT_CONFIG_PATH || './config';
        this.routerConfig = this.loadRouterConfig();
        this.loadTenantConfigs();
    }
    static getInstance() {
        if (!ConfigManager.instance) {
            ConfigManager.instance = new ConfigManager();
        }
        return ConfigManager.instance;
    }
    loadRouterConfig() {
        const configPath = path_1.default.join(this.configPath, 'router.yaml');
        try {
            if (fs_1.default.existsSync(configPath)) {
                const configFile = fs_1.default.readFileSync(configPath, 'utf8');
                const config = js_yaml_1.default.load(configFile);
                logger_1.logger.info('Router configuration loaded from file', { configPath });
                return config;
            }
        }
        catch (error) {
            logger_1.logger.error('Failed to load router configuration', { error, configPath });
        }
        return {
            providers: this.getDefaultProviders(),
            defaultProvider: 'openai',
            healthCheckInterval: 30000,
            metricsEnabled: true,
            loggingLevel: 'info',
        };
    }
    getDefaultProviders() {
        return [
            {
                name: 'openai',
                type: 'openai',
                baseUrl: 'https://api.openai.com',
                apiKey: process.env.OPENAI_API_KEY || '',
                models: ['gpt-3.5-turbo', 'gpt-4', 'gpt-4-turbo-preview'],
                enabled: true,
                priority: 1,
                maxTokens: 4096,
                rateLimit: {
                    requestsPerMinute: 60,
                    tokensPerMinute: 150000,
                },
                healthCheck: {
                    endpoint: '/v1/models',
                    intervalMs: 30000,
                },
            },
            {
                name: 'anthropic',
                type: 'anthropic',
                baseUrl: 'https://api.anthropic.com',
                apiKey: process.env.ANTHROPIC_API_KEY || '',
                models: ['claude-3-sonnet-20240229', 'claude-3-opus-20240229', 'claude-3-haiku-20240307'],
                enabled: true,
                priority: 2,
                maxTokens: 4096,
                rateLimit: {
                    requestsPerMinute: 50,
                    tokensPerMinute: 100000,
                },
                healthCheck: {
                    endpoint: '/v1/complete',
                    intervalMs: 30000,
                },
            },
        ];
    }
    loadTenantConfigs() {
        const tenantsPath = path_1.default.join(this.configPath, 'tenants');
        try {
            if (!fs_1.default.existsSync(tenantsPath)) {
                logger_1.logger.warn('Tenants configuration directory not found, creating default', { tenantsPath });
                this.createDefaultTenantConfig();
                return;
            }
            const files = fs_1.default.readdirSync(tenantsPath);
            const configFiles = files.filter(file => file.endsWith('.yaml') || file.endsWith('.json'));
            for (const file of configFiles) {
                try {
                    const filePath = path_1.default.join(tenantsPath, file);
                    const content = fs_1.default.readFileSync(filePath, 'utf8');
                    let config;
                    if (file.endsWith('.yaml')) {
                        config = js_yaml_1.default.load(content);
                    }
                    else {
                        config = JSON.parse(content);
                    }
                    this.tenantConfigs.set(config.id, config);
                    logger_1.logger.info('Loaded tenant configuration', { tenantId: config.id, file });
                }
                catch (error) {
                    logger_1.logger.error('Failed to load tenant configuration', { file, error });
                }
            }
        }
        catch (error) {
            logger_1.logger.error('Failed to load tenant configurations', { error, tenantsPath });
            this.createDefaultTenantConfig();
        }
    }
    createDefaultTenantConfig() {
        const defaultTenant = {
            id: 'default',
            name: 'Default Tenant',
            apiKeys: ['default-api-key'],
            allowedProviders: ['openai', 'anthropic'],
            quotas: {
                requestsPerHour: 1000,
                tokensPerHour: 100000,
                costPerHour: 50,
            },
            routingPolicy: {
                strategy: 'least_latency',
                failoverEnabled: true,
                maxRetries: 3,
            },
            enabled: true,
        };
        this.tenantConfigs.set('default', defaultTenant);
        const tenantsPath = path_1.default.join(this.configPath, 'tenants');
        if (!fs_1.default.existsSync(tenantsPath)) {
            fs_1.default.mkdirSync(tenantsPath, { recursive: true });
        }
        const configPath = path_1.default.join(tenantsPath, 'default.yaml');
        fs_1.default.writeFileSync(configPath, js_yaml_1.default.dump(defaultTenant));
        logger_1.logger.info('Created default tenant configuration', { configPath });
    }
    getTenantConfig(tenantId) {
        return this.tenantConfigs.get(tenantId);
    }
    getAllTenantConfigs() {
        return Array.from(this.tenantConfigs.values());
    }
    getRouterConfig() {
        return this.routerConfig;
    }
    getProviderConfig(providerName) {
        return this.routerConfig.providers.find(p => p.name === providerName);
    }
    getEnabledProviders() {
        return this.routerConfig.providers.filter(p => p.enabled);
    }
    updateTenantConfig(tenantId, config) {
        this.tenantConfigs.set(tenantId, config);
        this.saveTenantConfig(config);
    }
    saveTenantConfig(config) {
        try {
            const tenantsPath = path_1.default.join(this.configPath, 'tenants');
            if (!fs_1.default.existsSync(tenantsPath)) {
                fs_1.default.mkdirSync(tenantsPath, { recursive: true });
            }
            const configPath = path_1.default.join(tenantsPath, `${config.id}.yaml`);
            fs_1.default.writeFileSync(configPath, js_yaml_1.default.dump(config));
            logger_1.logger.info('Saved tenant configuration', { tenantId: config.id, configPath });
        }
        catch (error) {
            logger_1.logger.error('Failed to save tenant configuration', { tenantId: config.id, error });
        }
    }
    reloadConfigs() {
        logger_1.logger.info('Reloading configurations');
        this.routerConfig = this.loadRouterConfig();
        this.tenantConfigs.clear();
        this.loadTenantConfigs();
    }
    validateTenantApiKey(apiKey) {
        for (const [tenantId, config] of this.tenantConfigs) {
            if (config.enabled && config.apiKeys.includes(apiKey)) {
                return tenantId;
            }
        }
        return null;
    }
}
exports.ConfigManager = ConfigManager;
//# sourceMappingURL=ConfigManager.js.map
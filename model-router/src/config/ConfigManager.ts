import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import { TenantConfig, RouterConfig, ProviderConfig } from '../types';
import { logger } from '../utils/logger';

export class ConfigManager {
  private static instance: ConfigManager;
  private tenantConfigs: Map<string, TenantConfig> = new Map();
  private routerConfig: RouterConfig;
  private configPath: string;

  private constructor() {
    this.configPath = process.env.TENANT_CONFIG_PATH || './config';
    this.routerConfig = this.loadRouterConfig();
    this.loadTenantConfigs();
  }

  public static getInstance(): ConfigManager {
    if (!ConfigManager.instance) {
      ConfigManager.instance = new ConfigManager();
    }
    return ConfigManager.instance;
  }

  private loadRouterConfig(): RouterConfig {
    const configPath = path.join(this.configPath, 'router.yaml');
    
    try {
      if (fs.existsSync(configPath)) {
        const configFile = fs.readFileSync(configPath, 'utf8');
        const config = yaml.load(configFile) as RouterConfig;
        logger.info('Router configuration loaded from file', { configPath });
        return config;
      }
    } catch (error) {
      logger.error('Failed to load router configuration', { error, configPath });
    }

    // Default configuration
    return {
      providers: this.getDefaultProviders(),
      defaultProvider: 'openai',
      healthCheckInterval: 30000,
      metricsEnabled: true,
      loggingLevel: 'info',
    };
  }

  private getDefaultProviders(): ProviderConfig[] {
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

  private loadTenantConfigs(): void {
    const tenantsPath = path.join(this.configPath, 'tenants');
    
    try {
      if (!fs.existsSync(tenantsPath)) {
        logger.warn('Tenants configuration directory not found, creating default', { tenantsPath });
        this.createDefaultTenantConfig();
        return;
      }

      const files = fs.readdirSync(tenantsPath);
      const configFiles = files.filter(file => file.endsWith('.yaml') || file.endsWith('.json'));

      for (const file of configFiles) {
        try {
          const filePath = path.join(tenantsPath, file);
          const content = fs.readFileSync(filePath, 'utf8');
          
          let config: TenantConfig;
          if (file.endsWith('.yaml')) {
            config = yaml.load(content) as TenantConfig;
          } else {
            config = JSON.parse(content) as TenantConfig;
          }

          this.tenantConfigs.set(config.id, config);
          logger.info('Loaded tenant configuration', { tenantId: config.id, file });
        } catch (error) {
          logger.error('Failed to load tenant configuration', { file, error });
        }
      }
    } catch (error) {
      logger.error('Failed to load tenant configurations', { error, tenantsPath });
      this.createDefaultTenantConfig();
    }
  }

  private createDefaultTenantConfig(): void {
    const defaultTenant: TenantConfig = {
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
    
    // Create the tenants directory and save the default config
    const tenantsPath = path.join(this.configPath, 'tenants');
    if (!fs.existsSync(tenantsPath)) {
      fs.mkdirSync(tenantsPath, { recursive: true });
    }

    const configPath = path.join(tenantsPath, 'default.yaml');
    fs.writeFileSync(configPath, yaml.dump(defaultTenant));
    logger.info('Created default tenant configuration', { configPath });
  }

  public getTenantConfig(tenantId: string): TenantConfig | undefined {
    return this.tenantConfigs.get(tenantId);
  }

  public getAllTenantConfigs(): TenantConfig[] {
    return Array.from(this.tenantConfigs.values());
  }

  public getRouterConfig(): RouterConfig {
    return this.routerConfig;
  }

  public getProviderConfig(providerName: string): ProviderConfig | undefined {
    return this.routerConfig.providers.find(p => p.name === providerName);
  }

  public getEnabledProviders(): ProviderConfig[] {
    return this.routerConfig.providers.filter(p => p.enabled);
  }

  public updateTenantConfig(tenantId: string, config: TenantConfig): void {
    this.tenantConfigs.set(tenantId, config);
    this.saveTenantConfig(config);
  }

  private saveTenantConfig(config: TenantConfig): void {
    try {
      const tenantsPath = path.join(this.configPath, 'tenants');
      if (!fs.existsSync(tenantsPath)) {
        fs.mkdirSync(tenantsPath, { recursive: true });
      }

      const configPath = path.join(tenantsPath, `${config.id}.yaml`);
      fs.writeFileSync(configPath, yaml.dump(config));
      logger.info('Saved tenant configuration', { tenantId: config.id, configPath });
    } catch (error) {
      logger.error('Failed to save tenant configuration', { tenantId: config.id, error });
    }
  }

  public reloadConfigs(): void {
    logger.info('Reloading configurations');
    this.routerConfig = this.loadRouterConfig();
    this.tenantConfigs.clear();
    this.loadTenantConfigs();
  }

  public validateTenantApiKey(apiKey: string): string | null {
    for (const [tenantId, config] of this.tenantConfigs) {
      if (config.enabled && config.apiKeys.includes(apiKey)) {
        return tenantId;
      }
    }
    return null;
  }
}

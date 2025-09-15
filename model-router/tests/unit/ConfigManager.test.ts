import { ConfigManager } from '../../src/config/ConfigManager';
import fs from 'fs';
import path from 'path';

// Mock fs module
jest.mock('fs');
const mockFs = fs as jest.Mocked<typeof fs>;

describe('ConfigManager', () => {
  let configManager: ConfigManager;
  const testConfigPath = './tests/fixtures/config';

  beforeEach(() => {
    // Reset the singleton instance
    (ConfigManager as any).instance = undefined;
    
    // Mock environment variables
    process.env.TENANT_CONFIG_PATH = testConfigPath;
    
    // Clear all mocks
    jest.clearAllMocks();
  });

  describe('getInstance', () => {
    it('should return a singleton instance', () => {
      const instance1 = ConfigManager.getInstance();
      const instance2 = ConfigManager.getInstance();
      
      expect(instance1).toBe(instance2);
    });
  });

  describe('validateTenantApiKey', () => {
    beforeEach(() => {
      // Mock file system for tenant config loading
      mockFs.existsSync.mockReturnValue(true);
      mockFs.readdirSync.mockReturnValue(['test.yaml'] as any);
      mockFs.readFileSync.mockReturnValue(`
id: "test"
name: "Test Tenant"
apiKeys:
  - "test-api-key"
  - "valid-key-123"
allowedProviders:
  - "openai"
quotas:
  requestsPerHour: 100
  tokensPerHour: 10000
routingPolicy:
  strategy: "least_latency"
  failoverEnabled: true
  maxRetries: 2
enabled: true
`);
      
      configManager = ConfigManager.getInstance();
    });

    it('should return tenant ID for valid API key', () => {
      const tenantId = configManager.validateTenantApiKey('test-api-key');
      expect(tenantId).toBe('test');
    });

    it('should return null for invalid API key', () => {
      const tenantId = configManager.validateTenantApiKey('invalid-key');
      expect(tenantId).toBeNull();
    });

    it('should return null for empty API key', () => {
      const tenantId = configManager.validateTenantApiKey('');
      expect(tenantId).toBeNull();
    });
  });

  describe('getTenantConfig', () => {
    beforeEach(() => {
      mockFs.existsSync.mockReturnValue(true);
      mockFs.readdirSync.mockReturnValue(['test.yaml'] as any);
      mockFs.readFileSync.mockReturnValue(`
id: "test"
name: "Test Tenant"
apiKeys:
  - "test-api-key"
allowedProviders:
  - "openai"
quotas:
  requestsPerHour: 100
  tokensPerHour: 10000
routingPolicy:
  strategy: "least_latency"
  failoverEnabled: true
  maxRetries: 2
enabled: true
`);
      
      configManager = ConfigManager.getInstance();
    });

    it('should return tenant configuration for existing tenant', () => {
      const config = configManager.getTenantConfig('test');
      
      expect(config).toBeDefined();
      expect(config?.id).toBe('test');
      expect(config?.name).toBe('Test Tenant');
      expect(config?.enabled).toBe(true);
    });

    it('should return undefined for non-existent tenant', () => {
      const config = configManager.getTenantConfig('non-existent');
      expect(config).toBeUndefined();
    });
  });

  describe('getProviderConfig', () => {
    beforeEach(() => {
      // Mock router config loading
      mockFs.existsSync.mockImplementation((path) => {
        if (path.toString().includes('router.yaml')) {
          return true;
        }
        return false;
      });

      mockFs.readFileSync.mockImplementation((path) => {
        if (path.toString().includes('router.yaml')) {
          return `
defaultProvider: "openai"
healthCheckInterval: 30000
metricsEnabled: true
loggingLevel: "info"
providers:
  - name: "openai"
    type: "openai"
    baseUrl: "https://api.openai.com"
    apiKey: "test-key"
    enabled: true
    priority: 1
    maxTokens: 4096
    models:
      - "gpt-3.5-turbo"
      - "gpt-4"
`;
        }
        return '';
      });

      configManager = ConfigManager.getInstance();
    });

    it('should return provider configuration for existing provider', () => {
      const config = configManager.getProviderConfig('openai');
      
      expect(config).toBeDefined();
      expect(config?.name).toBe('openai');
      expect(config?.type).toBe('openai');
      expect(config?.enabled).toBe(true);
    });

    it('should return undefined for non-existent provider', () => {
      const config = configManager.getProviderConfig('non-existent');
      expect(config).toBeUndefined();
    });
  });

  describe('getEnabledProviders', () => {
    beforeEach(() => {
      mockFs.existsSync.mockImplementation((path) => {
        if (path.toString().includes('router.yaml')) {
          return true;
        }
        return false;
      });

      mockFs.readFileSync.mockImplementation((path) => {
        if (path.toString().includes('router.yaml')) {
          return `
defaultProvider: "openai"
providers:
  - name: "openai"
    type: "openai"
    enabled: true
    priority: 1
    maxTokens: 4096
    models: ["gpt-3.5-turbo"]
  - name: "anthropic"
    type: "anthropic"
    enabled: false
    priority: 2
    maxTokens: 4096
    models: ["claude-3-sonnet"]
`;
        }
        return '';
      });

      configManager = ConfigManager.getInstance();
    });

    it('should return only enabled providers', () => {
      const enabledProviders = configManager.getEnabledProviders();
      
      expect(enabledProviders).toHaveLength(1);
      expect(enabledProviders[0]?.name).toBe('openai');
      expect(enabledProviders[0]?.enabled).toBe(true);
    });
  });
});

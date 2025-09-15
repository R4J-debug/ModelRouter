import { Router } from '../../src/routing/Router';
import { ConfigManager } from '../../src/config/ConfigManager';
import { HealthMonitor } from '../../src/routing/HealthMonitor';
import { MetricsCollector } from '../../src/metrics/MetricsCollector';
import { ProviderAdapter, TenantConfig, ChatCompletionRequest, ChatCompletionResponse } from '../../src/types';

// Mock dependencies
jest.mock('../../src/config/ConfigManager');
jest.mock('../../src/routing/HealthMonitor');
jest.mock('../../src/metrics/MetricsCollector');

describe('Router', () => {
  let router: Router;
  let mockConfigManager: jest.Mocked<ConfigManager>;
  let mockHealthMonitor: jest.Mocked<HealthMonitor>;
  let mockMetricsCollector: jest.Mocked<MetricsCollector>;
  let mockProvider1: jest.Mocked<ProviderAdapter>;
  let mockProvider2: jest.Mocked<ProviderAdapter>;

  const testTenantConfig: TenantConfig = {
    id: 'test',
    name: 'Test Tenant',
    apiKeys: ['test-key'],
    allowedProviders: ['provider1', 'provider2'],
    quotas: {
      requestsPerHour: 100,
      tokensPerHour: 10000,
    },
    routingPolicy: {
      strategy: 'least_latency',
      failoverEnabled: true,
      maxRetries: 2,
    },
    enabled: true,
  };

  const testRequest: ChatCompletionRequest = {
    model: 'gpt-3.5-turbo',
    messages: [
      { role: 'user', content: 'Hello, world!' }
    ],
    max_tokens: 100,
  };

  const testResponse: ChatCompletionResponse = {
    id: 'chatcmpl-test',
    object: 'chat.completion',
    created: Date.now(),
    model: 'gpt-3.5-turbo',
    choices: [{
      index: 0,
      message: {
        role: 'assistant',
        content: 'Hello! How can I help you today?',
      },
      finish_reason: 'stop',
    }],
    usage: {
      prompt_tokens: 10,
      completion_tokens: 15,
      total_tokens: 25,
    },
  };

  beforeEach(() => {
    // Create mock providers
    mockProvider1 = {
      name: 'provider1',
      isHealthy: jest.fn().mockResolvedValue(true),
      transformRequest: jest.fn().mockReturnValue({}),
      transformResponse: jest.fn().mockReturnValue(testResponse),
      makeRequest: jest.fn().mockResolvedValue(testResponse),
      isModelSupported: jest.fn().mockReturnValue(true),
      isEnabled: jest.fn().mockReturnValue(true),
      getPriority: jest.fn().mockReturnValue(1),
    } as unknown as jest.Mocked<ProviderAdapter>;

    mockProvider2 = {
      name: 'provider2',
      isHealthy: jest.fn().mockResolvedValue(true),
      transformRequest: jest.fn().mockReturnValue({}),
      transformResponse: jest.fn().mockReturnValue(testResponse),
      makeRequest: jest.fn().mockResolvedValue(testResponse),
      isModelSupported: jest.fn().mockReturnValue(true),
      isEnabled: jest.fn().mockReturnValue(true),
      getPriority: jest.fn().mockReturnValue(2),
    } as unknown as jest.Mocked<ProviderAdapter>;

    // Create mock dependencies
    mockConfigManager = ConfigManager.getInstance() as jest.Mocked<ConfigManager>;
    mockHealthMonitor = new HealthMonitor([], 30000) as jest.Mocked<HealthMonitor>;
    mockMetricsCollector = new MetricsCollector() as jest.Mocked<MetricsCollector>;

    // Mock health monitor methods
    mockHealthMonitor.getHealth = jest.fn().mockReturnValue({
      provider: 'provider1',
      healthy: true,
      latency: 100,
      lastChecked: new Date(),
      errorRate: 0,
      consecutiveFailures: 0,
    });
    mockHealthMonitor.recordFailure = jest.fn();
    mockHealthMonitor.recordSuccess = jest.fn();

    // Mock metrics collector methods
    mockMetricsCollector.recordRequest = jest.fn();

    // Create router instance
    router = new Router(
      [mockProvider1, mockProvider2],
      mockConfigManager,
      mockHealthMonitor,
      mockMetricsCollector
    );
  });

  describe('routeRequest', () => {
    it('should successfully route request to available provider', async () => {
      const response = await router.routeRequest(testRequest, testTenantConfig);

      expect(response).toBeDefined();
      expect(response.choices[0]?.message.content).toBe('Hello! How can I help you today?');
      expect(mockProvider1.makeRequest).toHaveBeenCalledWith(testRequest);
      expect(mockMetricsCollector.recordRequest).toHaveBeenCalled();
    });

    it('should fail over to second provider when first fails', async () => {
      // Make first provider fail
      mockProvider1.makeRequest = jest.fn().mockRejectedValue(new Error('Provider 1 failed'));

      const response = await router.routeRequest(testRequest, testTenantConfig);

      expect(response).toBeDefined();
      expect(mockProvider1.makeRequest).toHaveBeenCalled();
      expect(mockProvider2.makeRequest).toHaveBeenCalled();
      expect(mockHealthMonitor.recordFailure).toHaveBeenCalledWith('provider1');
    });

    it('should throw error when no providers available', async () => {
      // Make providers not support the model
      mockProvider1.isModelSupported = jest.fn().mockReturnValue(false);
      mockProvider2.isModelSupported = jest.fn().mockReturnValue(false);

      await expect(router.routeRequest(testRequest, testTenantConfig))
        .rejects.toThrow('No providers available for model');
    });

    it('should throw error when all providers fail', async () => {
      // Make all providers fail
      mockProvider1.makeRequest = jest.fn().mockRejectedValue(new Error('Provider 1 failed'));
      mockProvider2.makeRequest = jest.fn().mockRejectedValue(new Error('Provider 2 failed'));

      await expect(router.routeRequest(testRequest, testTenantConfig))
        .rejects.toThrow('All providers failed');
    });

    it('should respect max retries setting', async () => {
      const limitedRetryConfig = {
        ...testTenantConfig,
        routingPolicy: {
          ...testTenantConfig.routingPolicy,
          maxRetries: 1,
        },
      };

      // Make all providers fail
      mockProvider1.makeRequest = jest.fn().mockRejectedValue(new Error('Provider 1 failed'));
      mockProvider2.makeRequest = jest.fn().mockRejectedValue(new Error('Provider 2 failed'));

      await expect(router.routeRequest(testRequest, limitedRetryConfig))
        .rejects.toThrow('All providers failed');

      // Should only try first provider due to maxRetries: 1
      expect(mockProvider1.makeRequest).toHaveBeenCalledTimes(1);
      expect(mockProvider2.makeRequest).not.toHaveBeenCalled();
    });

    it('should skip unhealthy providers', async () => {
      // Make first provider unhealthy
      mockHealthMonitor.getHealth = jest.fn().mockImplementation((providerName) => {
        if (providerName === 'provider1') {
          return {
            provider: 'provider1',
            healthy: false,
            latency: 1000,
            lastChecked: new Date(),
            errorRate: 0.5,
            consecutiveFailures: 5,
          };
        }
        return {
          provider: 'provider2',
          healthy: true,
          latency: 100,
          lastChecked: new Date(),
          errorRate: 0,
          consecutiveFailures: 0,
        };
      });

      const response = await router.routeRequest(testRequest, testTenantConfig);

      expect(response).toBeDefined();
      expect(mockProvider1.makeRequest).not.toHaveBeenCalled();
      expect(mockProvider2.makeRequest).toHaveBeenCalled();
    });
  });

  describe('provider management', () => {
    it('should add new provider', () => {
      const newProvider = {
        name: 'provider3',
        isModelSupported: jest.fn().mockReturnValue(true),
        isEnabled: jest.fn().mockReturnValue(true),
      } as unknown as ProviderAdapter;

      router.addProvider(newProvider);
      const providers = router.getProviders();

      expect(providers).toContain('provider3');
    });

    it('should remove provider', () => {
      router.removeProvider('provider1');
      const providers = router.getProviders();

      expect(providers).not.toContain('provider1');
      expect(providers).toContain('provider2');
    });

    it('should get list of all providers', () => {
      const providers = router.getProviders();

      expect(providers).toContain('provider1');
      expect(providers).toContain('provider2');
      expect(providers).toHaveLength(2);
    });
  });
});

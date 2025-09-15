import request from 'supertest';
import express from 'express';
import axios from 'axios';
import ModelRouterServer from '../../src/index';

// Mock axios for provider API calls
jest.mock('axios');
const mockAxios = axios as jest.Mocked<typeof axios>;

describe('API Integration Tests', () => {
  let app: express.Application;
  let server: ModelRouterServer;

  beforeAll(async () => {
    // Set test environment
    process.env.NODE_ENV = 'test';
    process.env.PORT = '0'; // Use random port for testing
    process.env.TENANT_CONFIG_PATH = './tests/fixtures/config';
    process.env.OPENAI_API_KEY = 'test-openai-key';
    process.env.ANTHROPIC_API_KEY = 'test-anthropic-key';

    // Mock axios create
    const mockAxiosInstance = {
      post: jest.fn(),
      get: jest.fn(),
      defaults: {
        headers: {
          common: {},
        },
      },
      interceptors: {
        request: {
          use: jest.fn(),
        },
        response: {
          use: jest.fn(),
        },
      },
    };

    mockAxios.create.mockReturnValue(mockAxiosInstance as any);

    // Mock provider responses
    mockAxiosInstance.get.mockResolvedValue({
      status: 200,
      data: { data: [] },
    });

    mockAxiosInstance.post.mockResolvedValue({
      status: 200,
      data: {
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
      },
    });

    // Initialize server (but don't start listening)
    server = new ModelRouterServer();
    app = (server as any).app;
  });

  describe('Health Endpoints', () => {
    it('should return health status', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.body).toHaveProperty('status');
      expect(response.body).toHaveProperty('timestamp');
      expect(response.body).toHaveProperty('providers');
    });
  });

  describe('Chat Completions Endpoint', () => {
    const validRequest = {
      model: 'gpt-3.5-turbo',
      messages: [
        { role: 'user', content: 'Hello, world!' }
      ],
      max_tokens: 100,
    };

    it('should reject requests without authentication', async () => {
      await request(app)
        .post('/v1/chat/completions')
        .send(validRequest)
        .expect(401);
    });

    it('should reject requests with invalid API key', async () => {
      await request(app)
        .post('/v1/chat/completions')
        .set('Authorization', 'Bearer invalid-key')
        .send(validRequest)
        .expect(401);
    });

    it('should process valid chat completion request', async () => {
      const response = await request(app)
        .post('/v1/chat/completions')
        .set('Authorization', 'Bearer test-api-key')
        .send(validRequest)
        .expect(200);

      expect(response.body).toHaveProperty('id');
      expect(response.body).toHaveProperty('object', 'chat.completion');
      expect(response.body).toHaveProperty('choices');
      expect(response.body.choices).toHaveLength(1);
      expect(response.body.choices[0]).toHaveProperty('message');
      expect(response.body).toHaveProperty('usage');
    });

    it('should validate request schema', async () => {
      const invalidRequest = {
        model: 'gpt-3.5-turbo',
        // Missing required messages field
        max_tokens: 100,
      };

      await request(app)
        .post('/v1/chat/completions')
        .set('Authorization', 'Bearer test-api-key')
        .send(invalidRequest)
        .expect(400);
    });

    it('should handle temperature parameter', async () => {
      const requestWithTemp = {
        ...validRequest,
        temperature: 0.8,
      };

      const response = await request(app)
        .post('/v1/chat/completions')
        .set('Authorization', 'Bearer test-api-key')
        .send(requestWithTemp)
        .expect(200);

      expect(response.body).toHaveProperty('choices');
    });

    it('should handle system messages', async () => {
      const requestWithSystem = {
        model: 'gpt-3.5-turbo',
        messages: [
          { role: 'system', content: 'You are a helpful assistant.' },
          { role: 'user', content: 'Hello!' }
        ],
        max_tokens: 100,
      };

      const response = await request(app)
        .post('/v1/chat/completions')
        .set('Authorization', 'Bearer test-api-key')
        .send(requestWithSystem)
        .expect(200);

      expect(response.body).toHaveProperty('choices');
    });

    it('should support streaming chat completions', async (done) => {
      const streamingRequest = {
        model: 'gpt-3.5-turbo',
        messages: [
          { role: 'user', content: 'Count from 1 to 5' }
        ],
        max_tokens: 50,
        stream: true,
      };

      const response = request(app)
        .post('/v1/chat/completions')
        .set('Authorization', 'Bearer test-api-key')
        .send(streamingRequest);

      response.expect(200);
      response.expect('Content-Type', /text\/event-stream/);

      let receivedChunks = 0;
      let hasFinished = false;

      response.end((err, res) => {
        if (err) return done(err);
        
        // Parse the streaming response
        const data = res.text;
        const lines = data.split('\n');
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const dataStr = line.slice(6);
            if (dataStr === '[DONE]') {
              hasFinished = true;
            } else {
              try {
                const chunk = JSON.parse(dataStr);
                expect(chunk).toHaveProperty('object', 'chat.completion.chunk');
                expect(chunk).toHaveProperty('choices');
                receivedChunks++;
              } catch (parseError) {
                // Skip non-JSON lines
              }
            }
          }
        }

        expect(receivedChunks).toBeGreaterThan(0);
        expect(hasFinished).toBe(true);
        done();
      });
    }, 10000);

    it('should handle streaming with invalid model gracefully', async () => {
      const invalidStreamingRequest = {
        model: 'invalid-model',
        messages: [{ role: 'user', content: 'Hello' }],
        stream: true,
      };

      const response = await request(app)
        .post('/v1/chat/completions')
        .set('Authorization', 'Bearer test-api-key')
        .send(invalidStreamingRequest);

      // Should return streaming error response
      expect([200, 400, 503]).toContain(response.status);
      
      if (response.status === 200) {
        expect(response.headers['content-type']).toMatch(/text\/event-stream/);
      }
    });
  });

  describe('Models Endpoint', () => {
    it('should reject requests without authentication', async () => {
      await request(app)
        .get('/v1/models')
        .expect(401);
    });

    it('should return available models for authenticated tenant', async () => {
      const response = await request(app)
        .get('/v1/models')
        .set('Authorization', 'Bearer test-api-key')
        .expect(200);

      expect(response.body).toHaveProperty('object', 'list');
      expect(response.body).toHaveProperty('data');
      expect(Array.isArray(response.body.data)).toBe(true);
    });
  });

  describe('Admin Endpoints', () => {
    it('should require authentication for admin endpoints', async () => {
      await request(app)
        .get('/admin/providers')
        .expect(401);
    });

    it('should return provider information for authenticated admin', async () => {
      const response = await request(app)
        .get('/admin/providers')
        .set('Authorization', 'Bearer test-api-key')
        .expect(200);

      expect(response.body).toHaveProperty('providers');
      expect(response.body).toHaveProperty('total');
    });

    it('should return tenant information', async () => {
      const response = await request(app)
        .get('/admin/tenants')
        .set('Authorization', 'Bearer test-api-key')
        .expect(200);

      expect(response.body).toHaveProperty('tenants');
      expect(response.body).toHaveProperty('total');
    });

    it('should return health information', async () => {
      const response = await request(app)
        .get('/admin/health')
        .set('Authorization', 'Bearer test-api-key')
        .expect(200);

      expect(response.body).toHaveProperty('overall');
      expect(response.body).toHaveProperty('providers');
    });

    it('should return statistics', async () => {
      const response = await request(app)
        .get('/admin/stats')
        .set('Authorization', 'Bearer test-api-key')
        .expect(200);

      expect(response.body).toHaveProperty('requests');
      expect(response.body).toHaveProperty('providers');
      expect(response.body).toHaveProperty('tenants');
      expect(response.body).toHaveProperty('system');
    });
  });

  describe('Rate Limiting', () => {
    it('should enforce rate limits', async () => {
      const requests = [];
      const requestLimit = 5; // Assuming test rate limit is low

      // Make multiple requests quickly
      for (let i = 0; i < requestLimit + 2; i++) {
        requests.push(
          request(app)
            .post('/v1/chat/completions')
            .set('Authorization', 'Bearer test-api-key')
            .send({
              model: 'gpt-3.5-turbo',
              messages: [{ role: 'user', content: `Request ${i}` }],
            })
        );
      }

      const responses = await Promise.all(requests);
      
      // Some requests should be rate limited (429 status)
      const rateLimitedResponses = responses.filter(res => res.status === 429);
      expect(rateLimitedResponses.length).toBeGreaterThan(0);
    }, 10000);
  });

  describe('Error Handling', () => {
    it('should handle provider failures gracefully', async () => {
      // Mock provider failure
      const mockAxiosInstance = mockAxios.create();
      (mockAxiosInstance.post as jest.Mock).mockRejectedValue(new Error('Provider unavailable'));

      const response = await request(app)
        .post('/v1/chat/completions')
        .set('Authorization', 'Bearer test-api-key')
        .send({
          model: 'gpt-3.5-turbo',
          messages: [{ role: 'user', content: 'Hello!' }],
        });

      // Should handle gracefully, either with fallback or proper error
      expect([200, 503]).toContain(response.status);
    });

    it('should return 404 for unknown endpoints', async () => {
      await request(app)
        .get('/unknown/endpoint')
        .expect(404);
    });
  });

  describe('CORS and Security', () => {
    it('should include security headers', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.headers).toHaveProperty('x-content-type-options');
      expect(response.headers).toHaveProperty('x-frame-options');
    });

    it('should handle CORS preflight requests', async () => {
      await request(app)
        .options('/v1/chat/completions')
        .expect(204);
    });
  });
});

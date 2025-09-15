# Model Router

A production-ready, unified API router for multiple large language model providers, similar to OpenRouter.ai. This service provides a single interface to route requests across multiple LLM providers with intelligent routing, health monitoring, and failover capabilities.

## 🚀 Features

- **Unified API**: Single OpenAI-compatible endpoint (`/v1/chat/completions`) for all providers
- **Multi-Provider Support**: Built-in support for OpenAI, Anthropic, with extensible plugin architecture
- **Intelligent Routing**: Dynamic routing based on latency, cost, health, and custom rules
- **Health Monitoring**: Continuous health checks with automatic failover
- **Authentication & Multitenancy**: API key-based authentication with tenant isolation
- **Quota Management**: Per-tenant request, token, and cost quotas
- **Metrics & Monitoring**: Prometheus-compatible metrics and structured logging
- **High Availability**: Automatic failover and retry mechanisms
- **Configuration-Driven**: YAML-based configuration for providers and tenants

## 📋 Table of Contents

- [Quick Start](#-quick-start)
- [Architecture](#-architecture)
- [Configuration](#-configuration)
- [API Documentation](#-api-documentation)
- [Deployment](#-deployment)
- [Monitoring](#-monitoring)
- [Development](#-development)
- [Contributing](#-contributing)

## 🚀 Quick Start

### Prerequisites

- Node.js 18+ 
- npm or yarn
- API keys for desired providers (OpenAI, Anthropic, etc.)

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/your-org/model-router.git
   cd model-router
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment**
   ```bash
   cp env.example .env
   # Edit .env with your API keys and configuration
   ```

4. **Start the server**
   ```bash
   # Development
   npm run dev
   
   # Production
   npm run build
   npm start
   ```

The server will start on `http://localhost:3000` (or the port specified in `PORT` environment variable).

### Basic Usage

```bash
# Test the health endpoint
curl http://localhost:3000/health

# Make a chat completion request
curl -X POST http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your-api-key" \
  -d '{
    "model": "gpt-3.5-turbo",
    "messages": [
      {"role": "user", "content": "Hello, world!"}
    ],
    "max_tokens": 100
  }'
```

## 🏗 Architecture

### High-Level Overview

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Client Apps   │    │   Load Balancer │    │   Model Router  │
│                 │───▶│                 │───▶│                 │
│  Web, Mobile,   │    │    (Optional)   │    │  - Auth         │
│  API Clients    │    │                 │    │  - Routing      │
└─────────────────┘    └─────────────────┘    │  - Monitoring   │
                                              └─────────────────┘
                                                       │
                              ┌────────────────────────┼────────────────────────┐
                              │                        │                        │
                       ┌─────────────┐        ┌─────────────┐        ┌─────────────┐
                       │   OpenAI    │        │  Anthropic  │        │   Google    │
                       │     API     │        │     API     │        │     API     │
                       └─────────────┘        └─────────────┘        └─────────────┘
```

### Core Components

1. **Router Engine**: Intelligently routes requests based on configured strategies
2. **Provider Adapters**: Normalize requests/responses across different provider APIs
3. **Health Monitor**: Continuously monitors provider health and performance
4. **Authentication**: API key validation and tenant management
5. **Metrics Collector**: Collects and exposes Prometheus metrics
6. **Configuration Manager**: Handles dynamic configuration loading

### Routing Strategies

- **Round Robin**: Distributes requests evenly across providers
- **Least Latency**: Routes to the provider with lowest latency
- **Lowest Cost**: Routes to the most cost-effective provider
- **Custom Rules**: Route based on model patterns, time of day, etc.

## ⚙️ Configuration

### Environment Variables

Create a `.env` file based on `env.example`:

```bash
# Server Configuration
PORT=3000
NODE_ENV=production

# Provider API Keys
OPENAI_API_KEY=sk-your-openai-key
ANTHROPIC_API_KEY=sk-ant-your-anthropic-key

# Configuration Paths
TENANT_CONFIG_PATH=./config

# Logging
LOG_LEVEL=info
LOG_FORMAT=json

# Metrics
METRICS_PORT=9090
METRICS_ENABLED=true
```

### Provider Configuration

Edit `config/router.yaml`:

```yaml
providers:
  - name: "openai"
    type: "openai"
    baseUrl: "https://api.openai.com"
    apiKey: "${OPENAI_API_KEY}"
    enabled: true
    priority: 1
    models:
      - "gpt-3.5-turbo"
      - "gpt-4"
    rateLimit:
      requestsPerMinute: 60
      tokensPerMinute: 150000
```

### Tenant Configuration

Create tenant configs in `config/tenants/`:

```yaml
# config/tenants/my-tenant.yaml
id: "my-tenant"
name: "My Organization"
apiKeys:
  - "sk-my-tenant-key-123"
allowedProviders:
  - "openai"
  - "anthropic"
quotas:
  requestsPerHour: 1000
  tokensPerHour: 100000
routingPolicy:
  strategy: "least_latency"
  failoverEnabled: true
  maxRetries: 3
enabled: true
```

## 📚 API Documentation

### Authentication

All API requests require authentication via the `Authorization` header:

```
Authorization: Bearer your-api-key
```

### Chat Completions

**POST** `/v1/chat/completions`

OpenAI-compatible chat completions endpoint.

**Request Body:**
```json
{
  "model": "gpt-3.5-turbo",
  "messages": [
    {"role": "system", "content": "You are a helpful assistant."},
    {"role": "user", "content": "Hello!"}
  ],
  "max_tokens": 100,
  "temperature": 0.7,
  "top_p": 1.0,
  "stop": null,
  "stream": false
}
```

**Response:**
```json
{
  "id": "chatcmpl-abc123",
  "object": "chat.completion",
  "created": 1677652288,
  "model": "gpt-3.5-turbo",
  "choices": [{
    "index": 0,
    "message": {
      "role": "assistant",
      "content": "Hello! How can I help you today?"
    },
    "finish_reason": "stop"
  }],
  "usage": {
    "prompt_tokens": 9,
    "completion_tokens": 12,
    "total_tokens": 21
  },
  "provider": "openai",
  "routing_info": {
    "selected_provider": "openai",
    "latency_ms": 245,
    "attempts": 1
  }
}
```

### Models

**GET** `/v1/models`

List available models for the authenticated tenant.

### Admin Endpoints

- **GET** `/admin/providers` - List all providers and their status
- **GET** `/admin/tenants` - List all tenants and their usage
- **GET** `/admin/health` - Detailed health information
- **GET** `/admin/stats` - System statistics

### Health & Metrics

- **GET** `/health` - Basic health check
- **GET** `/metrics` - Prometheus metrics

## 🚀 Deployment

### Docker

```bash
# Build image
docker build -t model-router .

# Run container
docker run -p 3000:3000 -p 9090:9090 \
  -e OPENAI_API_KEY=your-key \
  -e ANTHROPIC_API_KEY=your-key \
  model-router
```

### Docker Compose

```yaml
version: '3.8'
services:
  model-router:
    build: .
    ports:
      - "3000:3000"
      - "9090:9090"
    environment:
      - OPENAI_API_KEY=your-key
      - ANTHROPIC_API_KEY=your-key
      - NODE_ENV=production
    volumes:
      - ./config:/app/config:ro
      - ./logs:/app/logs
    restart: unless-stopped
```

### Kubernetes

See `deploy/kubernetes/` for complete Kubernetes manifests.

### Production Considerations

1. **Load Balancing**: Use nginx or cloud load balancer
2. **SSL/TLS**: Terminate SSL at load balancer or reverse proxy
3. **Monitoring**: Set up Prometheus and Grafana
4. **Logging**: Configure log aggregation (ELK, Fluentd)
5. **Secrets**: Use Kubernetes secrets or cloud secret managers

## 📊 Monitoring

### Metrics

The service exposes Prometheus metrics on `/metrics`:

- `model_router_requests_total` - Total requests by provider/tenant
- `model_router_request_duration_seconds` - Request latency histogram
- `model_router_errors_total` - Error count by type
- `model_router_provider_health` - Provider health status
- `model_router_tokens_total` - Token usage by tenant

### Health Checks

- **Application Health**: `/health`
- **Detailed Health**: `/admin/health`
- **Container Health**: Docker healthcheck included

### Logging

Structured JSON logs with configurable levels:

```json
{
  "timestamp": "2024-01-15T10:30:00.000Z",
  "level": "info",
  "message": "Request completed successfully",
  "requestId": "req-123",
  "tenantId": "tenant-1",
  "provider": "openai",
  "latency": 245,
  "tokensUsed": 21
}
```

## 🛠 Development

### Setup Development Environment

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Run tests
npm test

# Run tests with coverage
npm run test:coverage

# Lint code
npm run lint
```

### Project Structure

```
model-router/
├── src/
│   ├── config/          # Configuration management
│   ├── controllers/     # HTTP request handlers
│   ├── middleware/      # Express middleware
│   ├── metrics/         # Metrics collection
│   ├── providers/       # Provider adapters
│   ├── routing/         # Routing engine
│   ├── types/          # TypeScript type definitions
│   └── utils/          # Utility functions
├── config/             # Configuration files
├── tests/              # Test files
├── design/            # Architecture docs
└── docs/              # Additional documentation
```

### Adding New Providers

1. **Create Provider Adapter**:
   ```typescript
   import { BaseProvider } from './BaseProvider';
   
   export class CustomProvider extends BaseProvider {
     async isHealthy(): Promise<boolean> { /* ... */ }
     transformRequest(request: ChatCompletionRequest) { /* ... */ }
     transformResponse(response: any) { /* ... */ }
     protected getEndpoint(): string { /* ... */ }
   }
   ```

2. **Update Configuration**:
   ```yaml
   providers:
     - name: "custom"
       type: "custom"
       baseUrl: "https://api.custom.com"
       # ... other config
   ```

3. **Register Provider**:
   Update `src/index.ts` to include the new provider.

### Testing

```bash
# Run all tests
npm test

# Run specific test suite
npm test -- ConfigManager

# Run tests in watch mode
npm run test:watch

# Generate coverage report
npm run test:coverage
```

## 📖 API Examples

### cURL Examples

```bash
# Basic chat completion
curl -X POST http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your-api-key" \
  -d '{
    "model": "gpt-3.5-turbo",
    "messages": [{"role": "user", "content": "What is the capital of France?"}],
    "max_tokens": 50
  }'

# With system message
curl -X POST http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your-api-key" \
  -d '{
    "model": "claude-3-sonnet",
    "messages": [
      {"role": "system", "content": "You are a helpful assistant."},
      {"role": "user", "content": "Explain quantum computing in simple terms."}
    ],
    "temperature": 0.7,
    "max_tokens": 200
  }'
```

### JavaScript/TypeScript

```typescript
const response = await fetch('http://localhost:3000/v1/chat/completions', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer your-api-key'
  },
  body: JSON.stringify({
    model: 'gpt-4',
    messages: [
      { role: 'user', content: 'Hello, world!' }
    ],
    max_tokens: 100
  })
});

const data = await response.json();
console.log(data.choices[0].message.content);
```

### Python

```python
import requests

response = requests.post(
    'http://localhost:3000/v1/chat/completions',
    headers={
        'Content-Type': 'application/json',
        'Authorization': 'Bearer your-api-key'
    },
    json={
        'model': 'gpt-3.5-turbo',
        'messages': [
            {'role': 'user', 'content': 'Hello, world!'}
        ],
        'max_tokens': 100
    }
)

data = response.json()
print(data['choices'][0]['message']['content'])
```

## 🔧 Configuration Reference

### Router Configuration (`config/router.yaml`)

| Field | Type | Description |
|-------|------|-------------|
| `defaultProvider` | string | Default provider when no routing rules match |
| `healthCheckInterval` | number | Health check interval in milliseconds |
| `metricsEnabled` | boolean | Enable metrics collection |
| `loggingLevel` | string | Log level (debug, info, warn, error) |
| `providers` | array | List of provider configurations |

### Provider Configuration

| Field | Type | Description |
|-------|------|-------------|
| `name` | string | Unique provider name |
| `type` | string | Provider type (openai, anthropic, custom) |
| `baseUrl` | string | Provider API base URL |
| `apiKey` | string | API key (supports env variables) |
| `enabled` | boolean | Enable/disable provider |
| `priority` | number | Provider priority (lower = higher priority) |
| `models` | array | Supported model names |
| `maxTokens` | number | Maximum tokens per request |
| `rateLimit` | object | Rate limiting configuration |

### Tenant Configuration

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Unique tenant identifier |
| `name` | string | Human-readable tenant name |
| `apiKeys` | array | List of valid API keys |
| `allowedProviders` | array | Providers this tenant can use |
| `quotas` | object | Usage quotas (requests, tokens, cost) |
| `routingPolicy` | object | Routing strategy configuration |
| `enabled` | boolean | Enable/disable tenant |

## 🐛 Troubleshooting

### Common Issues

1. **Provider Authentication Errors**
   - Verify API keys in environment variables
   - Check provider-specific authentication requirements

2. **Health Check Failures**
   - Ensure providers are accessible from your network
   - Check firewall and proxy settings

3. **High Latency**
   - Review routing strategy configuration
   - Monitor provider health metrics
   - Consider geographic proximity to providers

4. **Quota Exceeded Errors**
   - Check tenant quota configuration
   - Monitor usage via `/admin/stats` endpoint

### Debug Mode

Enable debug logging:
```bash
LOG_LEVEL=debug npm start
```

### Health Monitoring

Check provider health:
```bash
curl http://localhost:3000/admin/health
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Development Guidelines

- Follow TypeScript best practices
- Add tests for new features
- Update documentation
- Run linting and tests before submitting

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- Inspired by [OpenRouter.ai](https://openrouter.ai)
- Built with [Express.js](https://expressjs.com) and [TypeScript](https://www.typescriptlang.org)
- Metrics powered by [Prometheus](https://prometheus.io)

## 📞 Support

- 📧 Email: support@yourcompany.com
- 💬 Discord: [Join our community](https://discord.gg/yourserver)
- 📖 Documentation: [docs.yourcompany.com](https://docs.yourcompany.com)
- 🐛 Issues: [GitHub Issues](https://github.com/your-org/model-router/issues)

# Model Router Architecture

## Overview

The Model Router is designed as a high-performance, scalable service that provides a unified API interface for multiple large language model providers. The architecture follows microservice principles with clear separation of concerns, enabling easy maintenance, testing, and extensibility.

## System Architecture

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                          Client Layer                          │
├─────────────────────────────────────────────────────────────────┤
│  Web Apps  │  Mobile Apps  │  API Clients  │  SDKs/Libraries   │
└─────────────────────────────────────────────────────────────────┘
                                │
                ┌───────────────▼───────────────┐
                │        Load Balancer          │
                │    (nginx, ALB, etc.)         │
                └───────────────┬───────────────┘
                                │
┌───────────────────────────────▼───────────────────────────────┐
│                    Model Router Service                       │
├───────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐ │
│  │   API Layer │  │ Middleware  │  │    Core Components      │ │
│  │             │  │             │  │                         │ │
│  │ • REST API  │  │ • Auth      │  │ • Router Engine         │ │
│  │ • Validation│  │ • Quota     │  │ • Health Monitor        │ │
│  │ • Error     │  │ • Rate      │  │ • Metrics Collector     │ │
│  │   Handling  │  │   Limiting  │  │ • Config Manager        │ │
│  └─────────────┘  └─────────────┘  └─────────────────────────┘ │
└───────────────────────────────────────────────────────────────┘
                                │
        ┌───────────────────────┼───────────────────────┐
        │                       │                       │
┌───────▼────────┐     ┌────────▼────────┐     ┌───────▼────────┐
│   OpenAI API   │     │  Anthropic API  │     │   Google API   │
│                │     │                 │     │                │
│ • GPT Models   │     │ • Claude Models │     │ • Gemini       │
│ • Rate Limits  │     │ • Rate Limits   │     │ • Rate Limits  │
│ • Quotas       │     │ • Quotas        │     │ • Quotas       │
└────────────────┘     └─────────────────┘     └────────────────┘
```

### Component Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Express Application                      │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                  HTTP Layer                             │    │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐  │    │
│  │  │Controllers  │  │ Middleware  │  │   Routes        │  │    │
│  │  │             │  │             │  │                 │  │    │
│  │  │• Chat       │  │• Auth       │  │• /v1/chat       │  │    │
│  │  │• Admin      │  │• Quota      │  │• /admin         │  │    │
│  │  │• Health     │  │• Rate Limit │  │• /health        │  │    │
│  │  │• Metrics    │  │• CORS       │  │• /metrics       │  │    │
│  │  └─────────────┘  └─────────────┘  └─────────────────┘  │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                │                                │
│  ┌─────────────────────────────▼────────────────────────────┐   │
│  │                  Business Logic Layer                    │   │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐   │   │
│  │  │   Router    │  │   Health    │  │     Config      │   │   │
│  │  │   Engine    │  │  Monitor    │  │    Manager      │   │   │
│  │  │             │  │             │  │                 │   │   │
│  │  │• Strategy   │  │• Health     │  │• Tenant Config  │   │   │
│  │  │• Failover   │  │  Checks     │  │• Provider       │   │   │
│  │  │• Load Bal.  │  │• Latency    │  │  Config         │   │   │
│  │  │             │  │  Tracking   │  │• Dynamic        │   │   │
│  │  └─────────────┘  └─────────────┘  │  Reload         │   │   │
│  │                                    └─────────────────┘   │   │
│  └────────────────────────────────────────────────────────┘   │
│                                │                              │
│  ┌─────────────────────────────▼──────────────────────────┐   │
│  │                  Provider Layer                        │   │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐ │   │
│  │  │  Provider   │  │  Provider   │  │    Provider     │ │   │
│  │  │  Adapters   │  │  Adapters   │  │    Adapters     │ │   │
│  │  │             │  │             │  │                 │ │   │
│  │  │• OpenAI     │  │• Anthropic  │  │• Google         │ │   │
│  │  │• Transform  │  │• Transform  │  │• Custom         │ │   │
│  │  │• Normalize  │  │• Normalize  │  │• Future Provs   │ │   │
│  │  └─────────────┘  └─────────────┘  └─────────────────┘ │   │
│  └────────────────────────────────────────────────────────┘   │
│                                                               │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │              Infrastructure Layer                       │ │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐ │ │
│  │  │  Metrics    │  │   Logging   │  │   Utilities     │ │ │
│  │  │ Collector   │  │             │  │                 │ │ │
│  │  │             │  │• Winston    │  │• Validation     │ │ │
│  │  │• Prometheus │  │• Structured │  │• Error          │ │ │
│  │  │• Custom     │  │• Levels     │  │  Handling       │ │ │
│  │  │  Metrics    │  │             │  │• Type Safety    │ │ │
│  │  └─────────────┘  └─────────────┘  └─────────────────┘ │ │
│  └─────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

## Core Components

### 1. Router Engine (`src/routing/Router.ts`)

**Responsibilities:**
- Route incoming requests to appropriate providers
- Implement routing strategies (round-robin, least-latency, etc.)
- Handle failover and retry logic
- Track request metrics

**Key Features:**
- Multiple routing strategies
- Automatic failover
- Load balancing
- Request/response transformation
- Metrics collection

**Routing Strategies:**
1. **Round Robin**: Distributes requests evenly
2. **Least Latency**: Routes to fastest provider
3. **Lowest Cost**: Routes to cheapest provider
4. **Custom Rules**: Complex routing based on conditions

### 2. Provider Adapters (`src/providers/`)

**Base Provider (`BaseProvider.ts`):**
- Abstract base class for all providers
- Common functionality (HTTP client, auth, logging)
- Standardized interface for health checks

**Provider Implementations:**
- `OpenAIProvider.ts`: OpenAI API integration
- `AnthropicProvider.ts`: Anthropic API integration
- Extensible for future providers

**Responsibilities:**
- Normalize request/response formats
- Handle provider-specific authentication
- Transform data between OpenAI format and provider format
- Implement health check endpoints

### 3. Health Monitor (`src/routing/HealthMonitor.ts`)

**Responsibilities:**
- Continuous health monitoring of providers
- Latency tracking
- Error rate calculation
- Automatic provider failure detection

**Features:**
- Configurable health check intervals
- Moving average latency calculation
- Exponential backoff for failed providers
- Health status persistence

### 4. Configuration Manager (`src/config/ConfigManager.ts`)

**Responsibilities:**
- Load and manage configuration files
- Tenant management
- Provider configuration
- Dynamic configuration reloading

**Configuration Types:**
- Router configuration (`config/router.yaml`)
- Tenant configurations (`config/tenants/*.yaml`)
- Environment-based overrides

### 5. Authentication & Authorization (`src/middleware/auth.ts`)

**Components:**
- `AuthMiddleware`: API key validation
- `QuotaMiddleware`: Usage quota enforcement

**Features:**
- Multi-tenant API key management
- Per-tenant quotas (requests, tokens, cost)
- Rate limiting
- Request/response tracking

### 6. Metrics Collection (`src/metrics/MetricsCollector.ts`)

**Prometheus Metrics:**
- Request counters by provider/tenant
- Response time histograms
- Error rate tracking
- Provider health metrics
- System resource metrics

## Data Flow

### Request Processing Flow

```
1. Client Request
   │
   ├─→ Rate Limiting
   │
   ├─→ Authentication (API Key Validation)
   │
   ├─→ Authorization (Tenant Permissions)
   │
   ├─→ Quota Enforcement
   │
   ├─→ Request Validation
   │
   ├─→ Router Engine
   │   │
   │   ├─→ Provider Selection (Strategy-based)
   │   │
   │   ├─→ Health Check Validation
   │   │
   │   ├─→ Request Transformation
   │   │
   │   ├─→ Provider API Call
   │   │
   │   ├─→ Response Transformation
   │   │
   │   └─→ Metrics Recording
   │
   └─→ Response to Client
```

### Health Monitoring Flow

```
1. Health Monitor (Cron Job)
   │
   ├─→ For Each Provider:
   │   │
   │   ├─→ Execute Health Check
   │   │
   │   ├─→ Measure Latency
   │   │
   │   ├─→ Calculate Error Rate
   │   │
   │   ├─→ Update Health Status
   │   │
   │   └─→ Record Metrics
   │
   └─→ Provider Health Status Update
```

## Scalability Considerations

### Horizontal Scaling

1. **Stateless Design**: No shared state between instances
2. **Load Balancing**: Multiple instances behind load balancer
3. **Health Checks**: Each instance can perform independent health monitoring
4. **Configuration**: Shared configuration via network storage or config service

### Performance Optimization

1. **Connection Pooling**: Reuse HTTP connections to providers
2. **Caching**: Cache provider health status and configuration
3. **Async Processing**: Non-blocking I/O for all external calls
4. **Request Batching**: Support for batch requests (future enhancement)

### Monitoring & Observability

1. **Metrics**: Comprehensive Prometheus metrics
2. **Logging**: Structured JSON logging with correlation IDs
3. **Tracing**: Request tracing across providers (future enhancement)
4. **Alerting**: Health-based alerting rules

## Security Architecture

### Authentication Flow

```
1. Client → API Request with Bearer Token
2. AuthMiddleware → Validate API Key
3. ConfigManager → Look up Tenant Configuration
4. AuthMiddleware → Verify Tenant Status
5. Request → Continue to Authorization
```

### Authorization Matrix

| Endpoint | Public | Tenant | Admin |
|----------|--------|--------|-------|
| `/health` | ✓ | ✓ | ✓ |
| `/v1/chat/completions` | ✗ | ✓ | ✓ |
| `/v1/models` | ✗ | ✓ | ✓ |
| `/admin/*` | ✗ | ✗ | ✓ |
| `/metrics` | ✗ | ✗ | ✓ |

### Security Features

1. **API Key Management**: Secure tenant API key storage
2. **Rate Limiting**: Prevent abuse and DoS attacks
3. **Input Validation**: Comprehensive request validation
4. **Error Handling**: Secure error messages (no information leakage)
5. **CORS**: Configurable cross-origin request policies

## Error Handling

### Error Categories

1. **Client Errors (4xx)**:
   - Invalid API key
   - Malformed requests
   - Quota exceeded
   - Unsupported models

2. **Server Errors (5xx)**:
   - Provider unavailable
   - Internal routing errors
   - Health check failures

3. **Provider Errors**:
   - API failures
   - Rate limiting
   - Service unavailable

### Error Response Format

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error message",
    "type": "error_type",
    "details": {
      "additional": "context"
    }
  }
}
```

## Future Enhancements

### Planned Features

1. **Streaming Support**: Real-time response streaming
2. **Caching Layer**: Response caching for identical requests
3. **Request Batching**: Batch multiple requests efficiently
4. **Advanced Analytics**: Detailed usage analytics and reporting
5. **A/B Testing**: Route traffic for model comparison
6. **Cost Optimization**: Dynamic routing based on real-time costs

### Provider Ecosystem

1. **More Providers**: Google, Cohere, Hugging Face, etc.
2. **Custom Providers**: Easy integration of proprietary models
3. **Provider Marketplace**: Community-contributed providers
4. **Model Capabilities**: Auto-detection of provider capabilities

### Enterprise Features

1. **Multi-Region**: Deploy across multiple regions
2. **Compliance**: SOC2, GDPR, HIPAA compliance
3. **Audit Logging**: Comprehensive audit trails
4. **White-labeling**: Custom branding and domains

## Technology Stack

### Core Technologies

- **Runtime**: Node.js 18+
- **Framework**: Express.js
- **Language**: TypeScript
- **HTTP Client**: Axios
- **Validation**: Joi
- **Testing**: Jest
- **Metrics**: Prometheus (prom-client)
- **Logging**: Winston

### Development Tools

- **Linting**: ESLint + TypeScript rules
- **Formatting**: Prettier
- **CI/CD**: GitHub Actions
- **Containerization**: Docker
- **Orchestration**: Kubernetes (optional)

### Deployment

- **Container**: Docker multi-stage builds
- **Orchestration**: Kubernetes, Docker Compose
- **Monitoring**: Prometheus + Grafana
- **Logging**: ELK Stack, Fluentd
- **Cloud**: AWS, GCP, Azure compatible

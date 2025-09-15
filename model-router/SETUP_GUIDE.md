# 🚀 Model Router - Complete Setup Guide

## 📋 Prerequisites

- **Node.js 18+** (check with `node --version`)
- **npm or yarn** 
- **API Keys** for the providers you want to use:
  - OpenAI API Key
  - Anthropic API Key (optional)
  - Google API Key (optional, for future Gemini support)

## 🔧 Step 1: Environment Setup

### 1.1 Create Environment File

```bash
# Copy the example environment file
cp env.example .env
```

### 1.2 Edit your .env file with your API keys:

```bash
# Server Configuration
PORT=3000
NODE_ENV=development

# API Keys for Model Providers (REQUIRED)
OPENAI_API_KEY=sk-your-openai-api-key-here
ANTHROPIC_API_KEY=sk-ant-your-anthropic-api-key-here

# Optional Provider Keys
GOOGLE_API_KEY=your-google-api-key-here
COHERE_API_KEY=your-cohere-api-key-here

# Authentication
JWT_SECRET=your-super-secret-jwt-key-here-make-it-long-and-random
API_KEY_SALT=your-api-key-salt-here-also-make-it-random

# Logging Configuration
LOG_LEVEL=info
LOG_FORMAT=json

# Metrics Configuration  
METRICS_PORT=9090
METRICS_ENABLED=true

# Rate Limiting
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX_REQUESTS=100

# Health Check Configuration
HEALTH_CHECK_INTERVAL_MS=30000
PROVIDER_TIMEOUT_MS=10000
```

## 🔑 Step 2: Get Your API Keys

### OpenAI API Key (Required)
1. Go to [https://platform.openai.com/api-keys](https://platform.openai.com/api-keys)
2. Sign in or create an account
3. Click "Create new secret key"
4. Copy the key (starts with `sk-`)
5. Add it to your `.env` file

### Anthropic API Key (Optional)
1. Go to [https://console.anthropic.com/](https://console.anthropic.com/)
2. Sign in or create an account
3. Navigate to API Keys section
4. Generate a new key (starts with `sk-ant-`)
5. Add it to your `.env` file

## 📦 Step 3: Install Dependencies

```bash
# Install all dependencies
npm install

# If you prefer yarn
yarn install
```

## 🏗️ Step 4: Build the Application

```bash
# Build TypeScript to JavaScript
npm run build

# Verify build was successful
ls dist/
```

## ▶️ Step 5: Start the Server

### Development Mode (with hot reload)
```bash
npm run dev
```

### Production Mode
```bash
npm start
```

The server should start on `http://localhost:3000` (or your configured PORT).

## 🧪 Step 6: Test Your Setup

### 6.1 Health Check
```bash
curl http://localhost:3000/health
```

Expected response:
```json
{
  "status": "healthy",
  "timestamp": "2024-01-15T10:30:00.000Z",
  "providers": {
    "openai": true,
    "anthropic": true
  }
}
```

### 6.2 List Available Models
```bash
curl -H "Authorization: Bearer default-api-key" \
     http://localhost:3000/v1/models
```

### 6.3 Test Chat Completion (Non-Streaming)
```bash
curl -X POST http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer default-api-key" \
  -d '{
    "model": "gpt-3.5-turbo",
    "messages": [
      {"role": "user", "content": "Hello! Can you help me test this API?"}
    ],
    "max_tokens": 100
  }'
```

### 6.4 Test Streaming Chat Completion (NEW!)
```bash
curl -X POST http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer default-api-key" \
  -d '{
    "model": "gpt-3.5-turbo", 
    "messages": [
      {"role": "user", "content": "Tell me a short story about AI"}
    ],
    "max_tokens": 200,
    "stream": true
  }'
```

## 🔧 Step 7: Configuration (Optional)

### 7.1 Configure Providers
Edit `config/router.yaml` to enable/disable providers or adjust settings:

```yaml
providers:
  - name: "openai"
    type: "openai"
    enabled: true
    priority: 1
    models:
      - "gpt-3.5-turbo"
      - "gpt-4"
    rateLimit:
      requestsPerMinute: 60
      tokensPerMinute: 150000

  - name: "anthropic"
    type: "anthropic"
    enabled: true  # Set to false to disable
    priority: 2
    models:
      - "claude-3-sonnet"
      - "claude-3-opus"
```

### 7.2 Configure Tenants  
Edit `config/tenants/default.yaml` or create new tenant files:

```yaml
id: "my-company"
name: "My Company"
apiKeys:
  - "my-custom-api-key-12345"
allowedProviders:
  - "openai"
  - "anthropic"
quotas:
  requestsPerHour: 1000
  tokensPerHour: 100000
routingPolicy:
  strategy: "least_latency"  # or "round_robin", "lowest_cost"
  failoverEnabled: true
  maxRetries: 3
```

## 🧪 Step 8: Run Tests

```bash
# Run all tests
npm test

# Run tests with coverage
npm run test:coverage

# Run linting
npm run lint
```

## 📊 Step 9: Monitor Your Service

### Prometheus Metrics
```bash
curl http://localhost:9090/metrics
```

### Admin Endpoints (requires authentication)
```bash
# Provider status
curl -H "Authorization: Bearer default-api-key" \
     http://localhost:3000/admin/providers

# Tenant information  
curl -H "Authorization: Bearer default-api-key" \
     http://localhost:3000/admin/tenants

# Detailed health
curl -H "Authorization: Bearer default-api-key" \
     http://localhost:3000/admin/health

# Usage statistics
curl -H "Authorization: Bearer default-api-key" \
     http://localhost:3000/admin/stats
```

## 🐳 Step 10: Docker Setup (Optional)

### Build Docker Image
```bash
docker build -t model-router .
```

### Run with Docker
```bash
docker run -p 3000:3000 -p 9090:9090 \
  -e OPENAI_API_KEY=your-openai-key \
  -e ANTHROPIC_API_KEY=your-anthropic-key \
  model-router
```

### Docker Compose
```bash
# Create docker-compose.yml (see example in repo)
docker-compose up -d
```

## 🔍 Troubleshooting

### Common Issues

1. **Port Already in Use**
   ```bash
   # Change PORT in .env file or kill existing process
   lsof -ti:3000 | xargs kill -9
   ```

2. **API Key Errors**
   - Verify your API keys are correct
   - Check they have proper permissions
   - Ensure no extra spaces in .env file

3. **Provider Unavailable**
   ```bash
   # Check provider health
   curl http://localhost:3000/admin/health
   ```

4. **Build Errors**
   ```bash
   # Clean and rebuild
   rm -rf dist node_modules
   npm install
   npm run build
   ```

### Debug Mode
```bash
# Enable debug logging
LOG_LEVEL=debug npm run dev
```

## 🎯 Next Steps

Now that your Model Router is running, you can:

1. **Test Streaming**: Use the streaming examples above
2. **Add More Providers**: Implement Google/Cohere providers
3. **Monitor Usage**: Set up Grafana dashboards
4. **Scale Up**: Deploy to production with Kubernetes
5. **Customize**: Add your own routing strategies

## 🆘 Need Help?

- Check the main README.md for detailed documentation
- Review the architecture docs in `design/architecture.md`
- Look at test examples in `tests/` directory
- Check logs in development mode for detailed error info

## 🎉 Congratulations!

Your Model Router is now fully operational with:
- ✅ Multi-provider support (OpenAI, Anthropic)
- ✅ **Streaming support** (NEW!)
- ✅ Health monitoring
- ✅ Intelligent routing
- ✅ Authentication & quotas
- ✅ Prometheus metrics
- ✅ Production-ready containerization

Happy routing! 🚀


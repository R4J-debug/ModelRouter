#!/bin/bash

# Model Router Quick Start Script (Unix/Linux/macOS)
# Run this script to set up and test your Model Router

set -e

echo "🤖 Model Router Quick Start"
echo "============================"
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo -e "${RED}❌ Node.js not found! Please install Node.js 18+ first.${NC}"
    echo -e "${YELLOW}   Download from: https://nodejs.org/${NC}"
    exit 1
fi

NODE_VERSION=$(node --version)
echo -e "${GREEN}✅ Node.js detected: $NODE_VERSION${NC}"

# Check if .env exists, create if not
if [ ! -f ".env" ]; then
    echo -e "${YELLOW}📝 Creating .env file...${NC}"
    
    echo -n "Enter your OpenAI API Key (required): "
    read -r OPENAI_KEY
    
    echo -n "Enter your Anthropic API Key (optional, press Enter to skip): "
    read -r ANTHROPIC_KEY
    
    # Generate random secrets
    JWT_SECRET="super-secret-jwt-key-$(date +%s)$RANDOM"
    API_KEY_SALT="api-key-salt-$(date +%s)$RANDOM"
    
    # Create .env file
    cat > .env << EOF
# Server Configuration
PORT=3000
NODE_ENV=development

# API Keys for Model Providers
OPENAI_API_KEY=$OPENAI_KEY
ANTHROPIC_API_KEY=$ANTHROPIC_KEY

# Authentication
JWT_SECRET=$JWT_SECRET
API_KEY_SALT=$API_KEY_SALT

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
EOF

    echo -e "${GREEN}✅ .env file created!${NC}"
else
    echo -e "${GREEN}✅ .env file already exists${NC}"
fi

# Install dependencies
echo -e "${YELLOW}📦 Installing dependencies...${NC}"
npm install
echo -e "${GREEN}✅ Dependencies installed!${NC}"

# Build the application
echo -e "${YELLOW}🏗️ Building application...${NC}"
npm run build
echo -e "${GREEN}✅ Build successful!${NC}"

# Start the server in background
echo -e "${YELLOW}🚀 Starting Model Router...${NC}"
npm start &
SERVER_PID=$!

# Wait for server to start
echo -e "${YELLOW}⏳ Waiting for server to start...${NC}"
sleep 5

# Test if server is running
if curl -s http://localhost:3000/health > /dev/null; then
    echo -e "${GREEN}✅ Server is running!${NC}"
    
    # Get health status
    HEALTH=$(curl -s http://localhost:3000/health | grep -o '"status":"[^"]*"' | cut -d'"' -f4)
    echo -e "${CYAN}📊 Health status: $HEALTH${NC}"
else
    echo -e "${RED}❌ Server failed to start or is not responding${NC}"
    kill $SERVER_PID 2>/dev/null || true
    exit 1
fi

# Run quick tests
echo ""
echo -e "${CYAN}🧪 Running Quick Tests...${NC}"
echo -e "${CYAN}========================${NC}"

# Test 1: List models
echo -e "${BLUE}Testing models endpoint...${NC}"
if curl -s -H "Authorization: Bearer default-api-key" http://localhost:3000/v1/models | grep -q '"object":"list"'; then
    echo -e "${GREEN}✅ Models endpoint working${NC}"
    MODEL_COUNT=$(curl -s -H "Authorization: Bearer default-api-key" http://localhost:3000/v1/models | grep -o '"id":' | wc -l)
    echo -e "${CYAN}   Available models: $MODEL_COUNT${NC}"
else
    echo -e "${RED}❌ Models endpoint failed${NC}"
fi

# Test 2: Chat completion
echo -e "${BLUE}Testing chat completion...${NC}"
CHAT_RESPONSE=$(curl -s -X POST http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer default-api-key" \
  -d '{
    "model": "gpt-3.5-turbo",
    "messages": [{"role": "user", "content": "Say hello in exactly 2 words."}],
    "max_tokens": 10
  }')

if echo "$CHAT_RESPONSE" | grep -q '"choices"'; then
    echo -e "${GREEN}✅ Chat completion working${NC}"
    CONTENT=$(echo "$CHAT_RESPONSE" | grep -o '"content":"[^"]*"' | cut -d'"' -f4)
    PROVIDER=$(echo "$CHAT_RESPONSE" | grep -o '"provider":"[^"]*"' | cut -d'"' -f4)
    echo -e "${CYAN}   Response: $CONTENT${NC}"
    echo -e "${CYAN}   Provider: $PROVIDER${NC}"
else
    echo -e "${RED}❌ Chat completion failed${NC}"
fi

# Test 3: Streaming test
echo -e "${BLUE}Testing streaming...${NC}"
STREAM_RESPONSE=$(curl -s -X POST http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer default-api-key" \
  -d '{
    "model": "gpt-3.5-turbo",
    "messages": [{"role": "user", "content": "Count: 1, 2"}],
    "max_tokens": 15,
    "stream": true
  }')

if echo "$STREAM_RESPONSE" | grep -q "data: " && echo "$STREAM_RESPONSE" | grep -q "\[DONE\]"; then
    echo -e "${GREEN}✅ Streaming endpoint working${NC}"
    echo -e "${CYAN}   Response contains proper streaming format${NC}"
else
    echo -e "${YELLOW}⚠️ Streaming response might not be in proper format${NC}"
fi

echo ""
echo -e "${GREEN}🎉 Setup Complete!${NC}"
echo -e "${GREEN}==================${NC}"
echo ""
echo -e "${CYAN}🌐 Your Model Router is running at: http://localhost:3000${NC}"
echo -e "${CYAN}📊 Metrics available at: http://localhost:9090/metrics${NC}"
echo ""
echo -e "${YELLOW}🧪 To run more comprehensive tests:${NC}"
echo -e "   ${NC}node examples/test-streaming.js${NC}"
echo -e "   ${NC}bash examples/quick-test.sh${NC}"
echo ""
echo -e "${YELLOW}📚 Next steps:${NC}"
echo -e "   ${NC}1. Check SETUP_GUIDE.md for detailed configuration${NC}"
echo -e "   ${NC}2. Review README.md for full documentation${NC}"
echo -e "   ${NC}3. Test with your favorite OpenAI-compatible client${NC}"
echo -e "   ${NC}4. Set up monitoring dashboards${NC}"
echo ""
echo -e "${YELLOW}⚠️  Server is running in background (PID: $SERVER_PID)${NC}"
echo -e "${YELLOW}   To stop: kill $SERVER_PID${NC}"
echo ""
echo -e "${GREEN}🚀 Happy routing!${NC}"

# Keep script running so server stays up
echo -e "${BLUE}Press Ctrl+C to stop the server and exit...${NC}"
trap "echo; echo 'Stopping server...'; kill $SERVER_PID 2>/dev/null || true; echo 'Server stopped. Goodbye!'; exit 0" INT

# Wait for the server process
wait $SERVER_PID


#!/bin/bash

# Quick Test Script for Model Router
# This script tests all major endpoints to verify your setup

set -e  # Exit on any error

BASE_URL="${MODEL_ROUTER_URL:-http://localhost:3000}"
API_KEY="${API_KEY:-default-api-key}"

echo "🤖 Model Router Quick Test"
echo "=========================="
echo "🌐 Base URL: $BASE_URL"
echo "🔑 API Key: ${API_KEY:0:10}..."
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Test function
test_endpoint() {
    local name="$1"
    local method="$2"
    local endpoint="$3"
    local data="$4"
    local expected_status="$5"
    
    echo -e "${BLUE}🧪 Testing: $name${NC}"
    
    if [ "$method" = "GET" ]; then
        response=$(curl -s -w "%{http_code}" -H "Authorization: Bearer $API_KEY" "$BASE_URL$endpoint")
    else
        response=$(curl -s -w "%{http_code}" -X "$method" -H "Content-Type: application/json" -H "Authorization: Bearer $API_KEY" -d "$data" "$BASE_URL$endpoint")
    fi
    
    # Extract status code (last 3 characters)
    status_code="${response: -3}"
    # Extract body (everything except last 3 characters)
    body="${response%???}"
    
    if [ "$status_code" = "$expected_status" ]; then
        echo -e "${GREEN}✅ PASS${NC} (Status: $status_code)"
        if [ ${#body} -gt 100 ]; then
            echo "   Response: ${body:0:100}..."
        else
            echo "   Response: $body"
        fi
    else
        echo -e "${RED}❌ FAIL${NC} (Expected: $expected_status, Got: $status_code)"
        echo "   Response: $body"
        return 1
    fi
    echo ""
}

# Test 1: Health Check
test_endpoint "Health Check" "GET" "/health" "" "200"

# Test 2: Models List
test_endpoint "List Models" "GET" "/v1/models" "" "200"

# Test 3: Chat Completion (Non-streaming)
chat_request='{
  "model": "gpt-3.5-turbo",
  "messages": [{"role": "user", "content": "Say hello in exactly 3 words."}],
  "max_tokens": 10
}'
test_endpoint "Chat Completion" "POST" "/v1/chat/completions" "$chat_request" "200"

# Test 4: Admin Providers
test_endpoint "Admin - Providers" "GET" "/admin/providers" "" "200"

# Test 5: Admin Health
test_endpoint "Admin - Health" "GET" "/admin/health" "" "200"

# Test 6: Metrics
echo -e "${BLUE}🧪 Testing: Metrics Endpoint${NC}"
metrics_response=$(curl -s -w "%{http_code}" -H "Authorization: Bearer $API_KEY" "$BASE_URL/metrics")
metrics_status="${metrics_response: -3}"
metrics_body="${metrics_response%???}"

if [ "$metrics_status" = "200" ]; then
    echo -e "${GREEN}✅ PASS${NC} (Status: $metrics_status)"
    # Count number of metrics
    metric_count=$(echo "$metrics_body" | grep -c "^model_router_" || echo "0")
    echo "   Found $metric_count model_router metrics"
else
    echo -e "${RED}❌ FAIL${NC} (Expected: 200, Got: $metrics_status)"
    echo "   Response: $metrics_body"
fi
echo ""

# Test 7: Streaming (basic test)
echo -e "${BLUE}🧪 Testing: Streaming Chat Completion${NC}"
streaming_request='{
  "model": "gpt-3.5-turbo",
  "messages": [{"role": "user", "content": "Count: 1, 2, 3"}],
  "max_tokens": 20,
  "stream": true
}'

streaming_response=$(curl -s -w "%{http_code}" -X POST \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $API_KEY" \
  -d "$streaming_request" \
  "$BASE_URL/v1/chat/completions")

streaming_status="${streaming_response: -3}"
streaming_body="${streaming_response%???}"

if [ "$streaming_status" = "200" ]; then
    echo -e "${GREEN}✅ PASS${NC} (Status: $streaming_status)"
    # Check if response contains streaming markers
    if echo "$streaming_body" | grep -q "data: " && echo "$streaming_body" | grep -q "\[DONE\]"; then
        echo "   ✅ Contains proper streaming format"
    else
        echo -e "${YELLOW}   ⚠️  Response format might not be proper streaming${NC}"
    fi
else
    echo -e "${RED}❌ FAIL${NC} (Expected: 200, Got: $streaming_status)"
    echo "   Response: $streaming_body"
fi
echo ""

# Test 8: Error Handling (Invalid API Key)
echo -e "${BLUE}🧪 Testing: Error Handling (Invalid API Key)${NC}"
error_response=$(curl -s -w "%{http_code}" -H "Authorization: Bearer invalid-key" "$BASE_URL/v1/models")
error_status="${error_response: -3}"
error_body="${error_response%???}"

if [ "$error_status" = "401" ]; then
    echo -e "${GREEN}✅ PASS${NC} (Status: $error_status)"
    echo "   Properly rejects invalid API keys"
else
    echo -e "${YELLOW}⚠️  UNEXPECTED${NC} (Expected: 401, Got: $error_status)"
    echo "   Response: $error_body"
fi
echo ""

# Summary
echo "🎯 Test Summary"
echo "==============="
echo -e "${GREEN}✅ Core functionality appears to be working!${NC}"
echo ""
echo "💡 Next Steps:"
echo "   1. Test with your actual OpenAI API key"
echo "   2. Try the advanced streaming test: node examples/test-streaming.js"
echo "   3. Set up monitoring with Prometheus/Grafana"
echo "   4. Configure additional providers (Anthropic, etc.)"
echo ""
echo "📚 For detailed testing, see:"
echo "   • SETUP_GUIDE.md - Complete setup instructions"
echo "   • README.md - Full documentation"
echo "   • examples/ - More test scripts"
echo ""
echo -e "${GREEN}🚀 Your Model Router is ready for action!${NC}"


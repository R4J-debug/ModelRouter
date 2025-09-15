# Model Router Quick Start Script (Windows PowerShell)
# Run this script to set up and test your Model Router

param(
    [string]$OpenAIKey = "",
    [string]$AnthropicKey = ""
)

Write-Host "🤖 Model Router Quick Start" -ForegroundColor Cyan
Write-Host "============================" -ForegroundColor Cyan
Write-Host ""

# Check if Node.js is installed
try {
    $nodeVersion = node --version
    Write-Host "✅ Node.js detected: $nodeVersion" -ForegroundColor Green
} catch {
    Write-Host "❌ Node.js not found! Please install Node.js 18+ first." -ForegroundColor Red
    Write-Host "   Download from: https://nodejs.org/" -ForegroundColor Yellow
    exit 1
}

# Check if .env exists, create if not
if (-not (Test-Path ".env")) {
    Write-Host "📝 Creating .env file..." -ForegroundColor Yellow
    
    if ($OpenAIKey -eq "") {
        $OpenAIKey = Read-Host "Enter your OpenAI API Key (required)"
    }
    
    if ($AnthropicKey -eq "") {
        $AnthropicKey = Read-Host "Enter your Anthropic API Key (optional, press Enter to skip)"
    }
    
    # Create .env file
    @"
# Server Configuration
PORT=3000
NODE_ENV=development

# API Keys for Model Providers
OPENAI_API_KEY=$OpenAIKey
ANTHROPIC_API_KEY=$AnthropicKey

# Authentication
JWT_SECRET=super-secret-jwt-key-$(Get-Random)
API_KEY_SALT=api-key-salt-$(Get-Random)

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
"@ | Out-File -FilePath ".env" -Encoding UTF8

    Write-Host "✅ .env file created!" -ForegroundColor Green
} else {
    Write-Host "✅ .env file already exists" -ForegroundColor Green
}

# Install dependencies
Write-Host "📦 Installing dependencies..." -ForegroundColor Yellow
try {
    npm install
    Write-Host "✅ Dependencies installed!" -ForegroundColor Green
} catch {
    Write-Host "❌ Failed to install dependencies" -ForegroundColor Red
    exit 1
}

# Build the application
Write-Host "🏗️ Building application..." -ForegroundColor Yellow
try {
    npm run build
    Write-Host "✅ Build successful!" -ForegroundColor Green
} catch {
    Write-Host "❌ Build failed" -ForegroundColor Red
    exit 1
}

# Start the server in background
Write-Host "🚀 Starting Model Router..." -ForegroundColor Yellow
$job = Start-Job -ScriptBlock { 
    Set-Location $using:PWD
    npm start 
}

# Wait for server to start
Write-Host "⏳ Waiting for server to start..." -ForegroundColor Yellow
Start-Sleep 5

# Test if server is running
try {
    $response = Invoke-RestMethod -Uri "http://localhost:3000/health" -Method Get
    Write-Host "✅ Server is running!" -ForegroundColor Green
    Write-Host "📊 Health status: $($response.status)" -ForegroundColor Cyan
} catch {
    Write-Host "❌ Server failed to start or is not responding" -ForegroundColor Red
    Stop-Job $job
    Remove-Job $job
    exit 1
}

# Run quick tests
Write-Host ""
Write-Host "🧪 Running Quick Tests..." -ForegroundColor Cyan
Write-Host "========================" -ForegroundColor Cyan

# Test 1: List models
try {
    $headers = @{ "Authorization" = "Bearer default-api-key" }
    $models = Invoke-RestMethod -Uri "http://localhost:3000/v1/models" -Headers $headers
    Write-Host "✅ Models endpoint working" -ForegroundColor Green
    Write-Host "   Available models: $($models.data.Count)" -ForegroundColor Cyan
} catch {
    Write-Host "❌ Models endpoint failed" -ForegroundColor Red
}

# Test 2: Chat completion
try {
    $headers = @{ 
        "Authorization" = "Bearer default-api-key"
        "Content-Type" = "application/json"
    }
    $body = @{
        model = "gpt-3.5-turbo"
        messages = @(
            @{ role = "user"; content = "Say hello in exactly 2 words." }
        )
        max_tokens = 10
    } | ConvertTo-Json -Depth 3

    $completion = Invoke-RestMethod -Uri "http://localhost:3000/v1/chat/completions" -Method Post -Headers $headers -Body $body
    Write-Host "✅ Chat completion working" -ForegroundColor Green
    Write-Host "   Response: $($completion.choices[0].message.content)" -ForegroundColor Cyan
    Write-Host "   Provider: $($completion.provider)" -ForegroundColor Cyan
} catch {
    Write-Host "❌ Chat completion failed: $($_.Exception.Message)" -ForegroundColor Red
}

# Test 3: Streaming test
Write-Host ""
Write-Host "🌊 Testing Streaming (basic check)..." -ForegroundColor Yellow
try {
    $streamBody = @{
        model = "gpt-3.5-turbo"
        messages = @(
            @{ role = "user"; content = "Count: 1, 2" }
        )
        max_tokens = 15
        stream = $true
    } | ConvertTo-Json -Depth 3

    # Note: PowerShell's Invoke-RestMethod doesn't handle streaming well
    # So we just check if the endpoint accepts the request
    $streamResponse = Invoke-WebRequest -Uri "http://localhost:3000/v1/chat/completions" -Method Post -Headers $headers -Body $streamBody -UseBasicParsing
    
    if ($streamResponse.StatusCode -eq 200 -and $streamResponse.Headers['Content-Type'] -match 'text/event-stream') {
        Write-Host "✅ Streaming endpoint responding correctly" -ForegroundColor Green
        Write-Host "   Content-Type: $($streamResponse.Headers['Content-Type'])" -ForegroundColor Cyan
    } else {
        Write-Host "⚠️ Streaming response unexpected format" -ForegroundColor Yellow
    }
} catch {
    Write-Host "❌ Streaming test failed: $($_.Exception.Message)" -ForegroundColor Red
}

Write-Host ""
Write-Host "🎉 Setup Complete!" -ForegroundColor Green
Write-Host "==================" -ForegroundColor Green
Write-Host ""
Write-Host "🌐 Your Model Router is running at: http://localhost:3000" -ForegroundColor Cyan
Write-Host "📊 Metrics available at: http://localhost:9090/metrics" -ForegroundColor Cyan
Write-Host ""
Write-Host "🧪 To run more comprehensive tests:" -ForegroundColor Yellow
Write-Host "   node examples/test-streaming.js" -ForegroundColor White
Write-Host ""
Write-Host "📚 Next steps:" -ForegroundColor Yellow
Write-Host "   1. Check SETUP_GUIDE.md for detailed configuration" -ForegroundColor White
Write-Host "   2. Review README.md for full documentation" -ForegroundColor White
Write-Host "   3. Test with your favorite OpenAI-compatible client" -ForegroundColor White
Write-Host "   4. Set up monitoring dashboards" -ForegroundColor White
Write-Host ""
Write-Host "⚠️  Server is running in background job ID: $($job.Id)" -ForegroundColor Yellow
Write-Host "   To stop: Stop-Job $($job.Id); Remove-Job $($job.Id)" -ForegroundColor Yellow
Write-Host ""
Write-Host "🚀 Happy routing!" -ForegroundColor Green


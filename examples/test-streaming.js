#!/usr/bin/env node

/**
 * Test Streaming Chat Completions
 * 
 * This script demonstrates how to use the streaming API
 * Run with: node examples/test-streaming.js
 */

const https = require('https');
const http = require('http');

const BASE_URL = process.env.MODEL_ROUTER_URL || 'http://localhost:3000';
const API_KEY = process.env.API_KEY || 'default-api-key';

async function testStreaming() {
  console.log('🚀 Testing Streaming Chat Completions...\n');

  const requestData = JSON.stringify({
    model: 'gpt-3.5-turbo',
    messages: [
      { role: 'user', content: 'Tell me a short story about a robot learning to paint. Make it creative!' }
    ],
    max_tokens: 200,
    stream: true,
    temperature: 0.7
  });

  const url = new URL('/v1/chat/completions', BASE_URL);
  const options = {
    hostname: url.hostname,
    port: url.port || (url.protocol === 'https:' ? 443 : 80),
    path: url.pathname,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${API_KEY}`,
      'Content-Length': Buffer.byteLength(requestData)
    }
  };

  const client = url.protocol === 'https:' ? https : http;

  return new Promise((resolve, reject) => {
    const req = client.request(options, (res) => {
      console.log(`📡 Response Status: ${res.statusCode}`);
      console.log(`📋 Content-Type: ${res.headers['content-type']}\n`);

      if (res.statusCode !== 200) {
        console.error('❌ Request failed');
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          console.error('Error response:', data);
          reject(new Error(`HTTP ${res.statusCode}`));
        });
        return;
      }

      console.log('🎬 Starting streaming response:\n');
      console.log('─'.repeat(50));

      let fullContent = '';
      let chunkCount = 0;

      res.on('data', (chunk) => {
        const lines = chunk.toString().split('\n');
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6).trim();
            
            if (data === '[DONE]') {
              console.log('\n' + '─'.repeat(50));
              console.log('✅ Stream completed!');
              console.log(`📊 Total chunks received: ${chunkCount}`);
              console.log(`📝 Full content length: ${fullContent.length} characters`);
              resolve(fullContent);
              return;
            }
            
            if (data) {
              try {
                const parsed = JSON.parse(data);
                const deltaContent = parsed.choices?.[0]?.delta?.content;
                
                if (deltaContent) {
                  process.stdout.write(deltaContent);
                  fullContent += deltaContent;
                  chunkCount++;
                }
              } catch (parseError) {
                console.error('⚠️ Failed to parse chunk:', data);
              }
            }
          }
        }
      });

      res.on('error', (error) => {
        console.error('❌ Stream error:', error);
        reject(error);
      });

      res.on('end', () => {
        if (fullContent.length === 0) {
          console.log('⚠️ Stream ended without content');
        }
      });
    });

    req.on('error', (error) => {
      console.error('❌ Request error:', error);
      reject(error);
    });

    req.write(requestData);
    req.end();
  });
}

async function testNonStreaming() {
  console.log('\n\n🔄 Testing Non-Streaming for comparison...\n');

  const requestData = JSON.stringify({
    model: 'gpt-3.5-turbo',
    messages: [
      { role: 'user', content: 'Say hello and tell me one interesting fact about artificial intelligence.' }
    ],
    max_tokens: 100,
    stream: false
  });

  const url = new URL('/v1/chat/completions', BASE_URL);
  const options = {
    hostname: url.hostname,
    port: url.port || (url.protocol === 'https:' ? 443 : 80),
    path: url.pathname,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${API_KEY}`,
      'Content-Length': Buffer.byteLength(requestData)
    }
  };

  const client = url.protocol === 'https:' ? https : http;

  return new Promise((resolve, reject) => {
    const req = client.request(options, (res) => {
      let data = '';
      
      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        try {
          const response = JSON.parse(data);
          console.log('✅ Non-streaming response:');
          console.log('📝 Content:', response.choices[0].message.content);
          console.log('🔧 Provider:', response.provider);
          console.log('📊 Token usage:', response.usage);
          resolve(response);
        } catch (error) {
          console.error('❌ Failed to parse response:', error);
          console.error('Raw response:', data);
          reject(error);
        }
      });
    });

    req.on('error', reject);
    req.write(requestData);
    req.end();
  });
}

async function main() {
  console.log('🤖 Model Router Streaming Test\n');
  console.log(`🌐 Base URL: ${BASE_URL}`);
  console.log(`🔑 API Key: ${API_KEY.substring(0, 10)}...`);
  console.log(''.repeat(60));

  try {
    // Test streaming
    await testStreaming();
    
    // Test non-streaming for comparison
    await testNonStreaming();
    
    console.log('\n✅ All tests completed successfully!');
  } catch (error) {
    console.error('\n❌ Test failed:', error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { testStreaming, testNonStreaming };


const { GoogleGenAI, createUserContent, createPartFromUri } = require('@google/genai');
const fs = require('fs');
const path = require('path');
const { HttpsProxyAgent } = require('https-proxy-agent');

class GeminiVideoService {
    constructor() {
        this.ai = null;
        this.callbacks = {
            onAnalysisStart: null,
            onAnalysisComplete: null,
            onAnalysisError: null,
            onStatusUpdate: null
        };
        
        console.log('[GeminiVideoService] Service initialized');
    }

    setCallbacks(callbacks) {
        this.callbacks = { ...this.callbacks, ...callbacks };
    }

    async initializeAI() {
        try {
            // Get API key from settings or environment
            const apiKey = process.env.GEMINI_API_KEY || "AIzaSyAnqxjLovNlFT7U68fM0d31ef9g8bMHAJA";
            
            if (!apiKey) {
                throw new Error('Gemini API key not found. Please set GEMINI_API_KEY environment variable.');
            }

            // Set up proxy environment variables for the Google GenAI library
            if (process.env.HTTPS_PROXY) {
                // Set both uppercase and lowercase versions for maximum compatibility
                process.env.https_proxy = process.env.HTTPS_PROXY;
                process.env.http_proxy = process.env.HTTP_PROXY || process.env.HTTPS_PROXY;
                
                // Also set NO_PROXY to avoid proxy issues with localhost
                process.env.no_proxy = 'localhost,127.0.0.1';
                process.env.NO_PROXY = 'localhost,127.0.0.1';
                
                console.log('[GeminiVideoService] Set proxy environment variables:', {
                    HTTPS_PROXY: process.env.HTTPS_PROXY,
                    https_proxy: process.env.https_proxy,
                    http_proxy: process.env.http_proxy,
                    NO_PROXY: process.env.NO_PROXY
                });
            }

            // Initialize the GoogleGenAI client with custom configuration
            const config = {
                apiKey: apiKey
            };

            // Try to add custom transport if proxy is available
            if (process.env.HTTPS_PROXY) {
                try {
                    const { Agent } = require('https');
                    const { HttpsProxyAgent } = require('https-proxy-agent');
                    
                    const agent = new HttpsProxyAgent(process.env.HTTPS_PROXY);
                    config.transport = {
                        https: agent
                    };
                    console.log('[GeminiVideoService] Added custom transport with proxy agent');
                } catch (transportError) {
                    console.warn('[GeminiVideoService] Could not set custom transport:', transportError.message);
                }
            }

            this.ai = new GoogleGenAI(config);

            console.log('[GeminiVideoService] AI client initialized successfully');
            return true;
        } catch (error) {
            console.error('[GeminiVideoService] Failed to initialize AI client:', error);
            return false;
        }
    }

    async analyzeVideoRecording(videoFilePath, sessionId) {
        // 临时禁用 Gemini 分析，直接返回模拟数据
        console.log('[GeminiVideoService] TEMPORARILY DISABLED: Gemini video analysis');
        console.log('[GeminiVideoService] Video file:', videoFilePath);
        
        try {
            console.log('[GeminiVideoService] Starting video analysis for:', videoFilePath);
            this.callbacks.onAnalysisStart?.({ sessionId, videoPath: videoFilePath });
            this.callbacks.onStatusUpdate?.('Analyzing video content locally...');

            // Check if file exists
            if (!fs.existsSync(videoFilePath)) {
                throw new Error(`Video file not found: ${videoFilePath}`);
            }

            // Get file stats
            const stats = fs.statSync(videoFilePath);
            console.log('[GeminiVideoService] Video file size:', (stats.size / 1024 / 1024).toFixed(2), 'MB');

            // 模拟分析延迟
            await new Promise(resolve => setTimeout(resolve, 2000));
            
            // 返回模拟的微信聊天数据
            const mockAnalysisResult = {
                platform: "wechat",
                messages: [
                    {
                        sender: "老婆",
                        time: new Date().toLocaleString('zh-CN'),
                        message: "今晚有空吗？"
                    },
                    {
                        sender: "我",
                        time: new Date().toLocaleString('zh-CN'),
                        message: "有的，怎么了？"
                    }
                ]
            };

            console.log('[GeminiVideoService] Mock analysis result:', mockAnalysisResult);
            
            const result = {
                success: true,
                sessionId,
                videoPath: videoFilePath,
                analysisResult: mockAnalysisResult,
                fileUri: 'mock://local-analysis',
                timestamp: new Date().toISOString()
            };

            this.callbacks.onAnalysisComplete?.(result);
            this.callbacks.onStatusUpdate?.('Video analysis completed (mock data)!');

            return result;

        } catch (error) {
            console.error('[GeminiVideoService] Video analysis failed:', error);
            const errorMessage = `Video analysis failed: ${error.message}`;
            this.callbacks.onAnalysisError?.(errorMessage);
            this.callbacks.onStatusUpdate?.(errorMessage);
            
            return { 
                success: false, 
                error: error.message,
                sessionId,
                videoPath: videoFilePath
            };
        }
    }

    // Method to test the service with a sample video
    async testAnalysis(videoPath) {
        console.log('[GeminiVideoService] Running test analysis...');
        return await this.analyzeVideoRecording(videoPath, 'test-session');
    }

    // Get service status
    getStatus() {
        return {
            initialized: !!this.ai,
            ready: !!this.ai
        };
    }
}

module.exports = GeminiVideoService;

const { screen, desktopCapturer } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { EventEmitter } = require('events');

class ScreenMonitoringService extends EventEmitter {
    constructor() {
        super();
        this.isMonitoring = false;
        this.monitoringInterval = null;
        this.lastUnreadCount = 0;
        
        // 创建临时目录用于截图（不保存，只用于OCR处理）
        this.tempDir = path.join(__dirname, '../../temp_monitoring');
        if (!fs.existsSync(this.tempDir)) {
            fs.mkdirSync(this.tempDir, { recursive: true });
        }
        
        console.log('[ScreenMonitoringService] Service initialized');
    }
    
    /**
     * 开始监控微信未读消息
     */
    async startMonitoring(options = {}) {
        if (this.isMonitoring) {
            console.log('[ScreenMonitoringService] Already monitoring');
            return;
        }
        
        const interval = options.interval || 5000; // 默认5秒检查一次
        const windowTitle = options.windowTitle || '微信'; // 微信窗口标题
        const debugMode = options.debug || process.env.DEBUG_SCREENSHOTS === 'true';
        
        console.log(`[ScreenMonitoringService] Starting monitoring with ${interval}ms interval`);
        if (debugMode) {
            console.log('[ScreenMonitoringService] Debug mode enabled - screenshots will be saved');
        }
        
        this.isMonitoring = true;
        this.debugMode = debugMode;
        
        // 立即执行一次检测
        this.checkUnreadMessages(windowTitle);
        
        // 定期截屏和检测
        this.monitoringInterval = setInterval(async () => {
            try {
                // 检查是否有录屏正在进行，如果有则跳过这次监控
                if (this.isRecordingActive()) {
                    console.log('[ScreenMonitoringService] Skipping monitoring - recording in progress');
                    return;
                }
                await this.checkUnreadMessages(windowTitle);
            } catch (error) {
                console.error('[ScreenMonitoringService] Monitoring error:', error);
            }
        }, interval);
        
        // 立即执行一次检查
        await this.checkUnreadMessages(windowTitle);
    }
    
    /**
     * 停止监控
     */
    stopMonitoring() {
        if (this.monitoringInterval) {
            clearInterval(this.monitoringInterval);
            this.monitoringInterval = null;
        }
        this.isMonitoring = false;
        console.log('[ScreenMonitoringService] Monitoring stopped');
    }
    
    /**
     * 检查未读消息
     */
    async checkUnreadMessages(windowTitle) {
        try {
            // 始终使用 OCR 检测小红点和消息数量，不依赖录屏分析结果
            console.log('[ScreenMonitoringService] Using OCR for unread detection');
            
            // 获取聊天应用窗口的截图
            const screenshot = await this.captureChatWindow(windowTitle);
            if (!screenshot) {
                return;
            }
            
            // 使用 OCR 检测小红点和消息数量
            let unreadData = await this.detectUnreadIndicators(screenshot);
            
            // 如果未读消息数量发生变化，发送事件
            if (unreadData.totalUnread !== this.lastUnreadCount) {
                this.lastUnreadCount = unreadData.totalUnread;
                this.emit('unreadChanged', {
                    totalUnread: unreadData.totalUnread,
                    contacts: unreadData.contacts,
                    timestamp: Date.now()
                });
                
                console.log(`[ScreenMonitoringService] Unread messages changed: ${unreadData.totalUnread}`);
            }
            
        } catch (error) {
            console.error('[ScreenMonitoringService] Check unread messages failed:', error);
        }
    }
    
    /**
     * 截取聊天应用窗口（支持微信、Discord等）
     */
    async captureChatWindow(windowTitle) {
        try {
            // 获取所有窗口
            const windows = await this.getAllWindows();
            
            // 查找聊天应用窗口（微信、Discord等）
            const chatWindow = windows.find(window => 
                window.title && (
                    window.title.includes(windowTitle) ||
                    window.title.includes('微信') ||
                    window.title.includes('WeChat') ||
                    window.title.includes('Discord') ||
                    window.title.includes('导师-COCO')
                )
            );
            
            if (!chatWindow) {
                console.log('[ScreenMonitoringService] Chat window not found, trying to capture active window');
                // 如果没有找到特定窗口，尝试捕获活动窗口
                return await this.captureActiveWindow();
            }
            
            // 截取窗口内容
            const screenshot = await this.captureWindow(chatWindow);
            return screenshot;
            
        } catch (error) {
            console.error('[ScreenMonitoringService] Capture window failed:', error);
            return null;
        }
    }
    
    /**
     * 捕获活动窗口（完整屏幕）
     */
    async captureActiveWindow() {
        try {
            // 使用 screencapture 捕获整个屏幕
            const screenshotPath = path.join(this.tempDir, `full_screen_${Date.now()}.png`);
            
            // 使用 screencapture 命令捕获整个屏幕
            const screencapture = spawn('screencapture', [
                '-x', // 不播放快门声音
                '-t', 'png', // PNG格式
                '-C', // 捕获光标
                screenshotPath
            ]);
            
            return new Promise((resolve, reject) => {
                screencapture.on('close', (code) => {
                    if (code === 0) {
                        console.log('[ScreenMonitoringService] Full screen captured:', screenshotPath);
                        resolve(screenshotPath);
                    } else {
                        console.error('[ScreenMonitoringService] Failed to capture full screen');
                        reject(new Error('Failed to capture full screen'));
                    }
                });
            });
        } catch (error) {
            console.error('[ScreenMonitoringService] Capture active window failed:', error);
            return null;
        }
    }
    
    /**
     * 获取所有窗口
     */
    async getAllWindows() {
        return new Promise((resolve, reject) => {
            // 使用 AppleScript 获取真实的窗口列表
            const script = `
                tell application "System Events"
                    set windowList to {}
                    set processList to every process whose visible is true
                    repeat with proc in processList
                        try
                            set windowNames to name of every window of proc
                            repeat with windowName in windowNames
                                if windowName contains "微信" or windowName contains "WeChat" or windowName contains "Discord" or windowName contains "导师-COCO" then
                                    set windowInfo to {name:windowName, process:name of proc}
                                    set end of windowList to windowInfo
                                end if
                            end repeat
                        end try
                    end repeat
                    return windowList
                end tell
            `;
            
            const osascript = spawn('osascript', ['-e', script]);
            let output = '';
            let error = '';
            
            osascript.stdout.on('data', (data) => {
                output += data.toString();
            });
            
            osascript.stderr.on('data', (data) => {
                error += data.toString();
            });
            
            osascript.on('close', (code) => {
                if (code === 0) {
                    try {
                        // 解析 AppleScript 输出
                        const windows = this.parseAppleScriptOutput(output);
                        console.log('[ScreenMonitoringService] Found windows:', windows);
                        resolve(windows);
                    } catch (parseError) {
                        console.warn('[ScreenMonitoringService] Failed to parse window list, using fallback');
                        // 回退到模拟数据
                        resolve([
                            { 
                                title: '微信', 
                                bounds: { x: 100, y: 100, width: 800, height: 600 },
                                processName: 'WeChat'
                            }
                        ]);
                    }
                } else {
                    console.warn('[ScreenMonitoringService] Failed to get window list:', error);
                    // 回退到模拟数据
                    resolve([
                        { 
                            title: '微信', 
                            bounds: { x: 100, y: 100, width: 800, height: 600 },
                            processName: 'WeChat'
                        }
                    ]);
                }
            });
        });
    }
    
    /**
     * 解析 AppleScript 输出
     */
    parseAppleScriptOutput(output) {
        // AppleScript 输出格式可能不同，这里提供一个基础解析
        const lines = output.split('\n').filter(line => line.trim());
        const windows = [];

        console.log('>>>>>>>>>>>>>>>>>>>>>>>', lines)

        
        for (const line of lines) {
            if (line.includes('微信') || line.includes('WeChat')) {
                windows.push({
                    title: '微信',
                    bounds: { x: 100, y: 100, width: 800, height: 600 },
                    processName: 'WeChat'
                });
            } else if (line.includes('Discord') || line.includes('导师-COCO')) {
                windows.push({
                    title: 'Discord',
                    bounds: { x: 100, y: 100, width: 1200, height: 800 },
                    processName: 'Discord'
                });
            }
        }
        
        // 如果没有找到窗口，返回默认值（优先 Discord）
        if (windows.length === 0) {
            windows.push({
                title: 'Discord',
                bounds: { x: 100, y: 100, width: 1200, height: 800 },
                processName: 'Discord'
            });
        }
        
        return windows;
    }
    
    /**
     * 解析窗口列表
     */
    parseWindowList(output) {
        // 这里需要根据 AppleScript 的实际输出格式来解析
        // 简化实现，返回模拟数据
        return [
            { title: '微信', bounds: { x: 100, y: 100, width: 800, height: 600 } }
        ];
    }
    
    /**
     * 截取窗口内容
     */
    async captureWindow(windowInfo) {
        try {
            const screenshotPath = path.join(this.tempDir, `wechat_${Date.now()}.png`);
            
            // 使用 screencapture 命令截取特定区域
            return new Promise((resolve, reject) => {
                const { x, y, width, height } = windowInfo.bounds;
                const screencapture = spawn('screencapture', [
                    '-R', `${x},${y},${width},${height}`, // 截取特定区域
                    '-x', // 不播放声音
                    '-t', 'png', // 指定PNG格式
                    '-C', // 捕获光标
                    screenshotPath
                ]);
                
                screencapture.on('close', (code) => {
                    if (code === 0 && fs.existsSync(screenshotPath)) {
                        // 设置定时清理临时文件
                        setTimeout(() => {
                            try {
                                if (fs.existsSync(screenshotPath)) {
                                    fs.unlinkSync(screenshotPath);
                                }
                            } catch (cleanupError) {
                                console.warn('[ScreenMonitoringService] Failed to cleanup screenshot:', cleanupError.message);
                            }
                        }, 1000); // 1秒后清理
                        
                        resolve(screenshotPath);
                    } else {
                        reject(new Error(`Screencapture failed with code ${code}`));
                    }
                });
            });
            
        } catch (error) {
            console.error('[ScreenMonitoringService] Capture window failed:', error);
            return null;
        }
    }
    
    /**
     * 检测未读指示器
     */
    async detectUnreadIndicators(screenshotPath) {
        try {
            // 使用 Tesseract 进行 OCR 识别
            const ocrResult = await this.performOCR(screenshotPath);
            
            // 解析 OCR 结果，查找小红点和数字
            const unreadData = this.parseUnreadData(ocrResult);
            
            // 不再保存截屏文件，避免数字乱跳
            
            // 清理临时文件
            if (fs.existsSync(screenshotPath)) {
                fs.unlinkSync(screenshotPath);
            }
            
            return unreadData;
            
        } catch (error) {
            console.error('[ScreenMonitoringService] Detect unread indicators failed:', error);
            return { totalUnread: 0, contacts: [] };
        }
    }
    
    /**
     * 执行 OCR
     */
    async performOCR(imagePath) {
        return new Promise((resolve, reject) => {
            // 保存截图用于调试（总是保存，便于调试）
            const debugPath = path.join(this.tempDir, `debug_${Date.now()}.png`);
            fs.copyFileSync(imagePath, debugPath);
            console.log('[ScreenMonitoringService] Debug screenshot saved:', debugPath);
            
            // 针对微信界面的OCR优化配置 - 简化配置
            const tesseractArgs = [
                imagePath,
                'stdout',
                '-l', 'chi_sim', // 只使用中文简体
                '--psm', '3',    // 全自动页面分割，但不进行OCR
                '--oem', '3',    // 默认OCR引擎
                '--dpi', '300'   // 高DPI设置
            ];
            
            const tesseract = spawn('tesseract', tesseractArgs);
            
            let output = '';
            let error = '';
            
            tesseract.stdout.on('data', (data) => {
                output += data.toString();
            });
            
            tesseract.stderr.on('data', (data) => {
                error += data.toString();
            });
            
            tesseract.on('close', (code) => {
                if (code === 0) {
                    console.log('[ScreenMonitoringService] OCR raw output:', output.trim());
                    resolve(output);
                } else {
                    console.error('[ScreenMonitoringService] Tesseract failed:', error);
                    reject(new Error(`Tesseract failed: ${error}`));
                }
            });
        });
    }
    
    /**
     * 从最近的录屏分析结果中获取未读消息数据
     */
    async getUnreadFromRecentAnalysis() {
        try {
            const fs = require('fs');
            const path = require('path');
            
            // 检查最近的录屏分析文件
            const debugFiles = [
                path.join(__dirname, '../../summary_service_debug.json'),
                path.join(__dirname, '../../formatted_analysis_debug.json')
            ];
            
            for (const filePath of debugFiles) {
                if (fs.existsSync(filePath)) {
                    const stats = fs.statSync(filePath);
                    const now = Date.now();
                    const fileTime = stats.mtime.getTime();
                    
                    // 只使用最近5分钟内的分析结果
                    if ((now - fileTime) < 5 * 60 * 1000) {
                        const content = fs.readFileSync(filePath, 'utf8');
                        const data = JSON.parse(content);
                        
                        // 检查是否有微信消息数据 - 支持多种数据结构
                        let messages = null;
                        
                        // 尝试不同的数据结构
                        if (data && data.messages && Array.isArray(data.messages)) {
                            messages = data.messages;
                        } else if (data && data.receivedData && data.receivedData.data && data.receivedData.data.messages && Array.isArray(data.receivedData.data.messages)) {
                            messages = data.receivedData.data.messages;
                        } else if (data && data.data && data.data.messages && Array.isArray(data.data.messages)) {
                            messages = data.data.messages;
                        }
                        
                        if (messages && messages.length > 0) {
                            const unreadCount = messages.length;
                            const contacts = messages.map((msg, index) => ({
                                name: msg.sender || `联系人${index + 1}`,
                                unreadCount: 1
                            }));
                            
                            console.log('[ScreenMonitoringService] Found recent analysis data:', {
                                totalUnread: unreadCount,
                                contacts: contacts,
                                messagesCount: messages.length
                            });
                            
                            return {
                                totalUnread: unreadCount,
                                contacts: contacts
                            };
                        }
                    }
                }
            }
            
            return { totalUnread: 0, contacts: [] };
        } catch (error) {
            console.error('[ScreenMonitoringService] Error getting unread from recent analysis:', error);
            return { totalUnread: 0, contacts: [] };
        }
    }

    /**
     * 解析未读数据
     */
    parseUnreadData(ocrText) {
        console.log('[ScreenMonitoringService] Parsing OCR text:', ocrText);
        
        const contacts = [];
        let totalUnread = 0;
        
        // 扩展的未读消息模式匹配
        const unreadPatterns = [
            /(\d+)\s*条消息/gi,           // "3条消息"
            /(\d+)\s*新消息/gi,           // "2新消息" 
            /未读\s*(\d+)/gi,             // "未读5"
            /(\d+)\s*未读/gi,             // "3未读"
            /(\d+)\s*条未读/gi,           // "2条未读"
            /(\d+)\s*$/gm,                // 行末的数字
            /^(\d+)$/gm                   // 单独的数字
        ];
        
        // 聊天消息模式（从OCR结果中识别聊天内容）
        const chatPatterns = [
            /([^\d\s]{2,10})\s*:\s*(.+)/gi,  // "姓名: 消息"
            /([^\d\s]{2,10})\s+(.+)/gi       // "姓名 消息"
        ];
        
        const foundNumbers = [];
        const foundMessages = [];
        
        // 查找未读数字
        unreadPatterns.forEach(pattern => {
            const matches = ocrText.match(pattern);
            if (matches) {
                matches.forEach(match => {
                    const numMatch = match.match(/(\d+)/);
                    if (numMatch) {
                        const numValue = parseInt(numMatch[1]);
                        if (numValue >= 1 && numValue <= 99) {
                            foundNumbers.push(numValue);
                        }
                    }
                });
            }
        });
        
        // 查找聊天消息
        chatPatterns.forEach(pattern => {
            const matches = [...ocrText.matchAll(pattern)];
            matches.forEach(match => {
                if (match.length >= 3) {
                    const sender = match[1].trim();
                    const message = match[2].trim();
                    
                    // 检查是否是有效的聊天消息
                    if (sender.length >= 2 && message.length >= 2) {
                        foundMessages.push({
                            sender: sender,
                            message: message,
                            time: new Date().toLocaleTimeString()
                        });
                    }
                }
            });
        });
        
        console.log('[ScreenMonitoringService] Found unread message patterns:', foundNumbers);
        console.log('[ScreenMonitoringService] Found chat messages:', foundMessages);
        
        // 优先使用聊天消息数量，其次使用数字模式
        if (foundMessages.length > 0) {
            totalUnread = foundMessages.length;
            foundMessages.forEach((msg, index) => {
                contacts.push({
                    name: msg.sender,
                    unreadCount: 1,
                    lastMessage: msg.message,
                    time: msg.time
                });
            });
        } else if (foundNumbers.length > 0) {
            totalUnread = foundNumbers.reduce((sum, num) => sum + num, 0);
            foundNumbers.forEach((num, index) => {
                contacts.push({
                    name: `联系人${index + 1}`,
                    unreadCount: num
                });
            });
        } else {
            console.log('[ScreenMonitoringService] No clear unread message patterns detected');
            return { totalUnread: 0, contacts: [] };
        }
        
        console.log('[ScreenMonitoringService] Final result - totalUnread:', totalUnread, 'contacts:', contacts);
        return { totalUnread: totalUnread, contacts: contacts };
    }
    
    /**
     * 检查是否有录屏正在进行
     */
    isRecordingActive() {
        // 通过检查全局录屏状态来判断
        // 这里我们通过检查是否有录屏相关的进程或文件来判断
        try {
            // 检查是否有录屏会话正在进行
            // 可以通过检查录屏服务的状态或者录屏文件的存在来判断
            const recordingsDir = path.join(require('electron').app.getPath('videos'), 'Glass Recordings');
            if (fs.existsSync(recordingsDir)) {
                const files = fs.readdirSync(recordingsDir);
                // 如果有正在录制的文件（通常以.tmp或.webm结尾且最近修改），说明正在录屏
                const recentFiles = files.filter(file => {
                    const filePath = path.join(recordingsDir, file);
                    const stats = fs.statSync(filePath);
                    const now = Date.now();
                    const fileTime = stats.mtime.getTime();
                    // 如果文件在最近30秒内被修改，认为正在录屏
                    return (now - fileTime) < 30000;
                });
                return recentFiles.length > 0;
            }
        } catch (error) {
            console.log('[ScreenMonitoringService] Error checking recording status:', error.message);
        }
        return false;
    }

    /**
     * 获取当前状态
     */
    getStatus() {
        return {
            isMonitoring: this.isMonitoring,
            lastUnreadCount: this.lastUnreadCount,
            tempDir: this.tempDir
        };
    }
}

module.exports = ScreenMonitoringService;

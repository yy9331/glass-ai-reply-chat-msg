const { EventEmitter } = require('events');

class UnreadMessageService extends EventEmitter {
    constructor() {
        super();
        this.messageService = null;
        this.contactService = null;
        this.unreadMessages = [];
        this.updateInterval = null;
        this.initializeServices();
        console.log('[UnreadMessageService] Service initialized');
    }

    async initializeServices() {
        try {
            const MessageService = require('../messages/messageService');
            const ContactService = require('../contacts/contactService');
            
            this.messageService = new MessageService();
            this.contactService = new ContactService();
            
            // 等待服务初始化完成
            await new Promise(resolve => setTimeout(resolve, 1000));
            
            console.log('[UnreadMessageService] Services initialized successfully');
            
            // 开始定期检查未读消息
            this.startPeriodicCheck();
        } catch (error) {
            console.error('[UnreadMessageService] Failed to initialize services:', error);
        }
    }

    /**
     * 开始定期检查未读消息
     */
    startPeriodicCheck(intervalMs = 5000) {
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
        }

        this.updateInterval = setInterval(async () => {
            await this.checkUnreadMessages();
        }, intervalMs);

        console.log('[UnreadMessageService] Started periodic check with interval:', intervalMs, 'ms');
    }

    /**
     * 停止定期检查
     */
    stopPeriodicCheck() {
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
            this.updateInterval = null;
            console.log('[UnreadMessageService] Stopped periodic check');
        }
    }

    /**
     * 检查未读消息
     */
    async checkUnreadMessages() {
        try {
            if (!this.messageService) {
                console.warn('[UnreadMessageService] Message service not ready');
                return;
            }

            const unreadMessages = await this.messageService.getUnreadMessages(50);
            
            // 检查是否有新的未读消息
            const hasNewMessages = this.hasNewMessages(unreadMessages);
            
            if (hasNewMessages) {
                this.unreadMessages = unreadMessages;
                this.emit('unreadMessagesUpdated', unreadMessages);
                console.log('[UnreadMessageService] Found', unreadMessages.length, 'contacts with unread messages');
            }
        } catch (error) {
            console.error('[UnreadMessageService] Failed to check unread messages:', error);
        }
    }

    /**
     * 检查是否有新的未读消息
     */
    hasNewMessages(newMessages) {
        if (this.unreadMessages.length !== newMessages.length) {
            return true;
        }

        // 检查消息内容是否发生变化
        for (let i = 0; i < newMessages.length; i++) {
            const newMsg = newMessages[i];
            const oldMsg = this.unreadMessages[i];
            
            if (!oldMsg || 
                oldMsg.contact.name !== newMsg.contact.name ||
                oldMsg.totalUnread !== newMsg.totalUnread ||
                oldMsg.latestMessageTime !== newMsg.latestMessageTime) {
                return true;
            }
        }

        return false;
    }

    /**
     * 获取当前未读消息
     */
    getUnreadMessages() {
        return this.unreadMessages;
    }

    /**
     * 标记消息为已回复
     */
    async markAsReplied(contactId) {
        try {
            if (!this.messageService) {
                console.warn('[UnreadMessageService] Message service not ready');
                return;
            }

            const markedCount = await this.messageService.markAllMessagesAsRepliedForContact(contactId);
            
            if (markedCount > 0) {
                console.log('[UnreadMessageService] Marked', markedCount, 'messages as replied');
                
                // 立即检查更新
                await this.checkUnreadMessages();
                
                this.emit('messagesMarkedAsReplied', { contactId, count: markedCount });
            }
            
            return markedCount;
        } catch (error) {
            console.error('[UnreadMessageService] Failed to mark messages as replied:', error);
            return 0;
        }
    }

    /**
     * 获取优先级最高的未读消息
     */
    getHighestPriorityUnreadMessages(limit = 5) {
        return this.unreadMessages
            .filter(contact => contact.totalUnread > 0)
            .sort((a, b) => {
                // 按优先级排序：紧急 > 重要 > 普通
                if (a.contact.priority !== b.contact.priority) {
                    return b.contact.priority - a.contact.priority;
                }
                // 按最新消息时间排序
                return b.latestMessageTime - a.latestMessageTime;
            })
            .slice(0, limit);
    }

    /**
     * 生成回复建议
     */
    async generateReplySuggestion(contactId, contactName, latestMessage) {
        try {
            // 获取联系人的对话历史
            const conversationHistory = await this.messageService.getContactConversationHistory(contactId, 10);
            
            // 基于对话历史和最新消息生成回复建议
            const suggestions = this.generateContextualReplies(contactName, latestMessage, conversationHistory);
            
            return suggestions;
        } catch (error) {
            console.error('[UnreadMessageService] Failed to generate reply suggestion:', error);
            return [];
        }
    }

    /**
     * 基于上下文生成回复建议
     */
    generateContextualReplies(contactName, latestMessage, conversationHistory) {
        const suggestions = [];
        
        // 基于消息内容生成基础回复
        const messageContent = latestMessage.message_content;
        
        if (messageContent.includes('？') || messageContent.includes('?')) {
            suggestions.push('好的，我看看');
            suggestions.push('让我想想');
            suggestions.push('这个我需要确认一下');
        }
        
        if (messageContent.includes('帮忙') || messageContent.includes('帮')) {
            suggestions.push('没问题，我来帮你');
            suggestions.push('好的，我尽力');
        }
        
        if (messageContent.includes('谢谢') || messageContent.includes('感谢')) {
            suggestions.push('不客气');
            suggestions.push('应该的');
        }
        
        // 基于关系类型生成个性化回复
        const contact = this.unreadMessages.find(c => c.contact.name === contactName);
        if (contact) {
            const relationship = contact.contact.relationship;
            
            if (relationship === 'family') {
                suggestions.push('好的，我知道了');
                suggestions.push('马上处理');
            } else if (relationship === 'colleague') {
                suggestions.push('收到，我会尽快处理');
                suggestions.push('好的，我安排一下');
            } else {
                suggestions.push('好的');
                suggestions.push('明白');
            }
        }
        
        // 添加通用回复
        suggestions.push('收到');
        suggestions.push('好的');
        suggestions.push('明白');
        
        // 去重并限制数量
        return [...new Set(suggestions)].slice(0, 5);
    }

    /**
     * 获取消息统计
     */
    async getMessageStats() {
        try {
            if (!this.messageService) {
                return null;
            }
            
            const stats = await this.messageService.getMessageStats();
            return {
                ...stats,
                currentUnreadContacts: this.unreadMessages.length,
                highestPriorityUnread: this.getHighestPriorityUnreadMessages(3)
            };
        } catch (error) {
            console.error('[UnreadMessageService] Failed to get message stats:', error);
            return null;
        }
    }

    /**
     * 处理来自 Gemini 分析的新消息
     */
    async processNewAnalysisData(analysisResult, sessionId) {
        try {
            if (!this.messageService || !analysisResult.messages) {
                return;
            }

            console.log('[UnreadMessageService] Processing new analysis data:', analysisResult);
            
            // 添加消息到数据库
            await this.messageService.addMessagesFromAnalysis(analysisResult, sessionId);
            
            // 立即检查未读消息
            await this.checkUnreadMessages();
            
            console.log('[UnreadMessageService] Processed analysis data successfully');
        } catch (error) {
            console.error('[UnreadMessageService] Failed to process analysis data:', error);
        }
    }

    /**
     * 清理服务
     */
    cleanup() {
        this.stopPeriodicCheck();
        this.removeAllListeners();
        console.log('[UnreadMessageService] Service cleaned up');
    }
}

module.exports = UnreadMessageService;

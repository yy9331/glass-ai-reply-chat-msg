const { v4: uuidv4 } = require('uuid');

class MessageService {
    constructor() {
        this.db = null;
        this.contactService = null;
        this.initialized = false;
        this.initializeDatabase();
        console.log('[MessageService] Service initialized');
    }

    async initializeDatabase() {
        try {
            const sqliteClient = require('../common/services/sqliteClient');
            this.db = sqliteClient.getDb();
            
            const ContactService = require('../contacts/contactService');
            this.contactService = new ContactService();
            
            this.initialized = true;
            console.log('[MessageService] Database initialized successfully');
        } catch (error) {
            console.error('[MessageService] Failed to initialize database:', error);
        }
    }

    async ensureInitialized() {
        if (!this.initialized) {
            await this.initializeDatabase();
        }
        return this.initialized;
    }

    /**
     * 添加消息到数据库
     */
    async addMessage(messageData) {
        try {
            const {
                contactId,
                platform,
                sender,
                messageContent,
                messageTime,
                messageType = 'text',
                urgencyLevel = 1
            } = messageData;

            const messageId = uuidv4();
            const now = Date.now();

            // 检查是否是未回复消息
            const isUnread = sender !== '我' && sender !== 'me' && sender !== 'self';
            const isReplied = !isUnread ? 1 : 0;
            const replyTime = isReplied ? messageTime : null;

            const insertQuery = `
                INSERT INTO messages (
                    id, contact_id, platform, sender, message_content,
                    message_time, is_replied, reply_time, urgency_level,
                    message_type, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `;

            this.db.prepare(insertQuery).run(
                messageId,
                contactId,
                platform,
                sender,
                messageContent,
                messageTime,
                isReplied,
                replyTime,
                urgencyLevel,
                messageType,
                now
            );

            console.log('[MessageService] Added message:', messageId, 'from', sender);
            return messageId;
        } catch (error) {
            console.error('[MessageService] Failed to add message:', error);
            throw error;
        }
    }

    /**
     * 批量添加消息（从 Gemini 分析结果）
     */
    async addMessagesFromAnalysis(analysisResult, sessionId) {
        try {
            const { platform, messages } = analysisResult;
            
            if (!messages || !Array.isArray(messages)) {
                console.warn('[MessageService] No valid messages in analysis result');
                return [];
            }

            const addedMessageIds = [];

            for (const message of messages) {
                const { sender, time, message: content } = message;
                
                // 获取或创建联系人
                const contactId = await this.contactService.upsertContact({
                    platform,
                    contactName: sender,
                    relationshipContext: this.inferRelationshipContext(sender, content),
                    priorityLevel: this.calculatePriorityLevel(sender, content)
                });

                // 解析时间戳
                const messageTime = this.parseTimestamp(time);

                // 添加消息
                const messageId = await this.addMessage({
                    contactId,
                    platform,
                    sender,
                    messageContent: content,
                    messageTime,
                    messageType: 'text'
                });

                addedMessageIds.push(messageId);
            }

            console.log('[MessageService] Added', addedMessageIds.length, 'messages from analysis');
            return addedMessageIds;
        } catch (error) {
            console.error('[MessageService] Failed to add messages from analysis:', error);
            throw error;
        }
    }

    /**
     * 获取未回复消息
     */
    async getUnreadMessages(limit = 20) {
        try {
            await this.ensureInitialized();
            
            if (!this.db) {
                console.warn('[MessageService] Database not available');
                return [];
            }

            const query = `
                SELECT m.*, c.contact_name, c.priority_level, c.relationship_context
                FROM messages m
                JOIN contacts c ON m.contact_id = c.id
                WHERE m.is_replied = 0
                ORDER BY 
                    c.priority_level DESC,
                    m.urgency_level DESC,
                    m.message_time DESC
                LIMIT ?
            `;

            const unreadMessages = this.db.prepare(query).all(limit);
            
            // 按联系人和优先级分组
            const groupedMessages = this.groupMessagesByContact(unreadMessages);
            
            return groupedMessages;
        } catch (error) {
            console.error('[MessageService] Failed to get unread messages:', error);
            return [];
        }
    }

    /**
     * 按联系人分组消息
     */
    groupMessagesByContact(messages) {
        const grouped = {};
        
        messages.forEach(message => {
            const contactName = message.contact_name;
            if (!grouped[contactName]) {
                grouped[contactName] = {
                    contact: {
                        id: message.contact_id,
                        name: contactName,
                        priority: message.priority_level,
                        relationship: message.relationship_context
                    },
                    messages: [],
                    totalUnread: 0,
                    latestMessageTime: 0
                };
            }
            
            grouped[contactName].messages.push(message);
            grouped[contactName].totalUnread++;
            grouped[contactName].latestMessageTime = Math.max(
                grouped[contactName].latestMessageTime,
                message.message_time
            );
        });

        // 转换为数组并按优先级排序
        return Object.values(grouped).sort((a, b) => {
            // 先按联系人优先级排序
            if (a.contact.priority !== b.contact.priority) {
                return b.contact.priority - a.contact.priority;
            }
            // 再按最新消息时间排序
            return b.latestMessageTime - a.latestMessageTime;
        });
    }

    /**
     * 标记消息为已回复
     */
    async markMessageAsReplied(messageId) {
        try {
            const now = Date.now();
            const query = `
                UPDATE messages 
                SET is_replied = 1, reply_time = ?
                WHERE id = ?
            `;

            this.db.prepare(query).run(now, messageId);

            // 更新联系人的最后回复时间
            const messageQuery = `SELECT contact_id FROM messages WHERE id = ?`;
            const message = this.db.prepare(messageQuery).get(messageId);
            
            if (message) {
                await this.contactService.updateLastReplyTime(message.contact_id);
            }

            console.log('[MessageService] Marked message as replied:', messageId);
        } catch (error) {
            console.error('[MessageService] Failed to mark message as replied:', error);
        }
    }

    /**
     * 标记联系人的所有消息为已回复
     */
    async markAllMessagesAsRepliedForContact(contactId) {
        try {
            const now = Date.now();
            const query = `
                UPDATE messages 
                SET is_replied = 1, reply_time = ?
                WHERE contact_id = ? AND is_replied = 0
            `;

            const result = this.db.prepare(query).run(now, contactId);
            
            // 更新联系人的最后回复时间
            await this.contactService.updateLastReplyTime(contactId);

            console.log('[MessageService] Marked', result.changes, 'messages as replied for contact:', contactId);
            return result.changes;
        } catch (error) {
            console.error('[MessageService] Failed to mark all messages as replied:', error);
            return 0;
        }
    }

    /**
     * 推断关系上下文
     */
    inferRelationshipContext(sender, content) {
        const familyKeywords = ['家', '妈', '爸', '老婆', '老公', '儿子', '女儿', '父母'];
        const workKeywords = ['工作', '项目', '会议', '老板', '同事', '公司'];
        const friendKeywords = ['朋友', '聚会', '吃饭', '看电影'];

        const hasFamilyKeywords = familyKeywords.some(keyword => content.includes(keyword));
        const hasWorkKeywords = workKeywords.some(keyword => content.includes(keyword));
        const hasFriendKeywords = friendKeywords.some(keyword => content.includes(keyword));

        if (hasFamilyKeywords) return 'family';
        if (hasWorkKeywords) return 'colleague';
        if (hasFriendKeywords) return 'friend';
        
        return 'friend'; // 默认
    }

    /**
     * 计算优先级等级
     */
    calculatePriorityLevel(sender, content) {
        // 基于内容关键词判断紧急程度
        const urgentKeywords = ['紧急', '急', '马上', '立即', '快', '急事'];
        const importantKeywords = ['重要', '需要', '帮忙', '请问', '可以吗'];
        
        const hasUrgentKeywords = urgentKeywords.some(keyword => content.includes(keyword));
        const hasImportantKeywords = importantKeywords.some(keyword => content.includes(keyword));

        if (hasUrgentKeywords) return 3; // 紧急
        if (hasImportantKeywords) return 2; // 重要
        return 1; // 普通
    }

    /**
     * 解析时间戳
     */
    parseTimestamp(timeString) {
        try {
            // 处理各种时间格式
            if (timeString.includes('/')) {
                // 格式: "2025/9/13 08:15:36"
                const date = new Date(timeString.replace(/\//g, '-'));
                return date.getTime();
            } else if (timeString.includes('-')) {
                // 格式: "2025-09-13 08:15:36"
                return new Date(timeString).getTime();
            } else {
                // 默认返回当前时间
                return Date.now();
            }
        } catch (error) {
            console.warn('[MessageService] Failed to parse timestamp:', timeString);
            return Date.now();
        }
    }

    /**
     * 获取联系人的对话历史
     */
    async getContactConversationHistory(contactId, limit = 50) {
        try {
            const query = `
                SELECT * FROM messages 
                WHERE contact_id = ? 
                ORDER BY message_time ASC 
                LIMIT ?
            `;

            const messages = await this.db.all(query, [contactId, limit]);
            return messages;
        } catch (error) {
            console.error('[MessageService] Failed to get conversation history:', error);
            return [];
        }
    }

    /**
     * 获取消息统计信息
     */
    async getMessageStats() {
        try {
            const statsQuery = `
                SELECT 
                    COUNT(*) as total_messages,
                    SUM(CASE WHEN is_replied = 0 THEN 1 ELSE 0 END) as unread_messages,
                    COUNT(DISTINCT contact_id) as unique_contacts
                FROM messages
            `;

            const stats = this.db.prepare(statsQuery).get();
            
            const priorityQuery = `
                SELECT 
                    priority_level,
                    COUNT(*) as count
                FROM contacts
                GROUP BY priority_level
            `;

            const priorityStats = await this.db.all(priorityQuery);
            
            return {
                ...stats,
                priorityBreakdown: priorityStats
            };
        } catch (error) {
            console.error('[MessageService] Failed to get message stats:', error);
            return {
                total_messages: 0,
                unread_messages: 0,
                unique_contacts: 0,
                priorityBreakdown: []
            };
        }
    }
}

module.exports = MessageService;

const { v4: uuidv4 } = require('uuid');

class ContactService {
    constructor() {
        this.db = null;
        this.initialized = false;
        this.initializeDatabase();
        console.log('[ContactService] Service initialized');
    }

    async initializeDatabase() {
        try {
            const sqliteClient = require('../common/services/sqliteClient');
            this.db = sqliteClient.getDb();
            this.initialized = true;
            console.log('[ContactService] Database initialized successfully');
        } catch (error) {
            console.error('[ContactService] Failed to initialize database:', error);
        }
    }

    async ensureInitialized() {
        if (!this.initialized) {
            await this.initializeDatabase();
        }
        return this.initialized;
    }

    /**
     * 添加或更新联系人
     */
    async upsertContact(contactData) {
        try {
            await this.ensureInitialized();
            
            if (!this.db) {
                console.warn('[ContactService] Database not available');
                return null;
            }

            const uid = 'default_user';
            const { platform, contactName, contactId, relationshipContext, priorityLevel = 1 } = contactData;
            
            // 检查联系人是否已存在
            const existingContact = await this.getContactByPlatformAndName(platform, contactName);
            
            const now = Date.now();
            
            if (existingContact) {
                // 更新现有联系人
                const updateQuery = `
                    UPDATE contacts 
                    SET last_message_time = ?, 
                        total_messages = total_messages + 1,
                        relationship_context = COALESCE(?, relationship_context),
                        priority_level = COALESCE(?, priority_level),
                        updated_at = ?
                    WHERE id = ?
                `;
                
                this.db.prepare(updateQuery).run(
                    now,
                    relationshipContext,
                    priorityLevel,
                    now,
                    existingContact.id
                );
                
                console.log('[ContactService] Updated existing contact:', contactName);
                return existingContact.id;
            } else {
                // 创建新联系人
                const contactId_new = uuidv4();
                const insertQuery = `
                    INSERT INTO contacts (
                        id, uid, platform, contact_name, contact_id, 
                        last_message_time, total_messages, priority_level,
                        relationship_context, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
                `;
                
                this.db.prepare(insertQuery).run(
                    contactId_new,
                    uid,
                    platform,
                    contactName,
                    contactId,
                    now,
                    priorityLevel,
                    relationshipContext,
                    now,
                    now
                );
                
                console.log('[ContactService] Created new contact:', contactName);
                return contactId_new;
            }
        } catch (error) {
            console.error('[ContactService] Failed to upsert contact:', error);
            throw error;
        }
    }

    /**
     * 根据平台和联系人名称获取联系人
     */
    async getContactByPlatformAndName(platform, contactName) {
        try {
            const uid = 'default_user';
            const query = `
                SELECT * FROM contacts 
                WHERE uid = ? AND platform = ? AND contact_name = ?
            `;
            
            const contact = this.db.prepare(query).get(uid, platform, contactName);
            return contact;
        } catch (error) {
            console.error('[ContactService] Failed to get contact:', error);
            return null;
        }
    }

    /**
     * 获取所有联系人
     */
    async getAllContacts() {
        try {
            const uid = 'default_user';
            const query = `
                SELECT * FROM contacts 
                WHERE uid = ? 
                ORDER BY priority_level DESC, last_message_time DESC
            `;
            
            const contacts = this.db.prepare(query).all(uid);
            return contacts;
        } catch (error) {
            console.error('[ContactService] Failed to get all contacts:', error);
            return [];
        }
    }

    /**
     * 更新联系人的最后回复时间
     */
    async updateLastReplyTime(contactId) {
        try {
            const now = Date.now();
            const query = `
                UPDATE contacts 
                SET last_reply_time = ?, updated_at = ?
                WHERE id = ?
            `;
            
            this.db.prepare(query).run(now, now, contactId);
            console.log('[ContactService] Updated last reply time for contact:', contactId);
        } catch (error) {
            console.error('[ContactService] Failed to update last reply time:', error);
        }
    }

    /**
     * 设置联系人优先级
     */
    async setContactPriority(contactId, priorityLevel) {
        try {
            const now = Date.now();
            const query = `
                UPDATE contacts 
                SET priority_level = ?, updated_at = ?
                WHERE id = ?
            `;
            
            this.db.prepare(query).run(priorityLevel, now, contactId);
            console.log('[ContactService] Updated priority for contact:', contactId, 'to', priorityLevel);
        } catch (error) {
            console.error('[ContactService] Failed to set contact priority:', error);
        }
    }

    /**
     * 获取联系人的对话历史
     */
    async getContactHistory(contactId, limit = 50) {
        try {
            const query = `
                SELECT * FROM messages 
                WHERE contact_id = ? 
                ORDER BY message_time DESC 
                LIMIT ?
            `;
            
            const messages = this.db.prepare(query).all(contactId, limit);
            return messages.reverse(); // 返回时间顺序
        } catch (error) {
            console.error('[ContactService] Failed to get contact history:', error);
            return [];
        }
    }

    /**
     * 分析联系人关系上下文
     */
    async analyzeRelationshipContext(contactId, recentMessages) {
        try {
            // 这里可以集成 AI 分析来推断关系类型
            // 暂时返回基本的推断逻辑
            
            const contact = await this.getContactById(contactId);
            if (!contact) return null;
            
            // 基于消息内容和频率推断关系
            const messageCount = recentMessages.length;
            const hasFamilyKeywords = recentMessages.some(msg => 
                msg.message_content.includes('家') || 
                msg.message_content.includes('妈') || 
                msg.message_content.includes('爸') ||
                msg.message_content.includes('老婆') ||
                msg.message_content.includes('老公')
            );
            
            const hasWorkKeywords = recentMessages.some(msg =>
                msg.message_content.includes('工作') ||
                msg.message_content.includes('项目') ||
                msg.message_content.includes('会议') ||
                msg.message_content.includes('老板')
            );
            
            let relationshipContext = 'friend';
            if (hasFamilyKeywords) {
                relationshipContext = 'family';
            } else if (hasWorkKeywords) {
                relationshipContext = 'colleague';
            } else if (messageCount > 100) {
                relationshipContext = 'close_friend';
            }
            
            // 更新联系人关系上下文
            const now = Date.now();
            const query = `
                UPDATE contacts 
                SET relationship_context = ?, updated_at = ?
                WHERE id = ?
            `;
            
            this.db.prepare(query).run(relationshipContext, now, contactId);
            
            return relationshipContext;
        } catch (error) {
            console.error('[ContactService] Failed to analyze relationship context:', error);
            return null;
        }
    }

    /**
     * 根据 ID 获取联系人
     */
    async getContactById(contactId) {
        try {
            const query = `SELECT * FROM contacts WHERE id = ?`;
            const contact = await this.db.get(query, [contactId]);
            return contact;
        } catch (error) {
            console.error('[ContactService] Failed to get contact by ID:', error);
            return null;
        }
    }
}

module.exports = ContactService;

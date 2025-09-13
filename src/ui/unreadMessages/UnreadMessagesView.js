import { LitElement, html, css } from 'lit';

export class UnreadMessagesView extends LitElement {
    static styles = css`
        :host {
            display: block;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-size: 14px;
            line-height: 1.4;
            color: #333;
        }

        .unread-messages-container {
            background: rgba(255, 255, 255, 0.95);
            border-radius: 12px;
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.1);
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255, 255, 255, 0.2);
            max-width: 400px;
            max-height: 500px;
            overflow: hidden;
        }

        .header {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 16px;
            text-align: center;
            position: relative;
        }

        .header h3 {
            margin: 0;
            font-size: 16px;
            font-weight: 600;
        }

        .unread-count {
            position: absolute;
            top: 8px;
            right: 12px;
            background: rgba(255, 255, 255, 0.2);
            border-radius: 12px;
            padding: 4px 8px;
            font-size: 12px;
            font-weight: 600;
        }

        .messages-list {
            max-height: 350px;
            overflow-y: auto;
            padding: 0;
        }

        .contact-item {
            display: flex;
            align-items: center;
            padding: 12px 16px;
            border-bottom: 1px solid #f0f0f0;
            cursor: pointer;
            transition: background-color 0.2s ease;
        }

        .contact-item:hover {
            background-color: #f8f9fa;
        }

        .contact-item:last-child {
            border-bottom: none;
        }

        .contact-avatar {
            width: 40px;
            height: 40px;
            border-radius: 50%;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            display: flex;
            align-items: center;
            justify-content: center;
            color: white;
            font-weight: 600;
            font-size: 16px;
            margin-right: 12px;
            flex-shrink: 0;
        }

        .contact-info {
            flex: 1;
            min-width: 0;
        }

        .contact-name {
            font-weight: 600;
            margin-bottom: 4px;
            display: flex;
            align-items: center;
            gap: 8px;
        }

        .priority-badge {
            padding: 2px 6px;
            border-radius: 4px;
            font-size: 10px;
            font-weight: 600;
            text-transform: uppercase;
        }

        .priority-urgent {
            background: #ff4757;
            color: white;
        }

        .priority-important {
            background: #ffa502;
            color: white;
        }

        .priority-normal {
            background: #70a1ff;
            color: white;
        }

        .latest-message {
            color: #666;
            font-size: 13px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .message-count {
            background: #ff4757;
            color: white;
            border-radius: 10px;
            padding: 2px 8px;
            font-size: 11px;
            font-weight: 600;
            margin-left: 8px;
        }

        .reply-button {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            border: none;
            border-radius: 6px;
            padding: 8px 12px;
            font-size: 12px;
            font-weight: 600;
            cursor: pointer;
            transition: transform 0.2s ease;
            margin-left: 8px;
        }

        .reply-button:hover {
            transform: translateY(-1px);
        }

        .reply-button:active {
            transform: translateY(0);
        }

        .empty-state {
            text-align: center;
            padding: 40px 20px;
            color: #999;
        }

        .empty-state-icon {
            font-size: 48px;
            margin-bottom: 16px;
        }

        .loading {
            text-align: center;
            padding: 20px;
            color: #666;
        }

        .stats-bar {
            background: #f8f9fa;
            padding: 12px 16px;
            border-top: 1px solid #e9ecef;
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 12px;
            color: #666;
        }

        .stat-item {
            display: flex;
            align-items: center;
            gap: 4px;
        }

        .quick-reply-suggestions {
            position: absolute;
            top: 100%;
            left: 0;
            right: 0;
            background: white;
            border: 1px solid #e9ecef;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
            z-index: 1000;
            max-height: 200px;
            overflow-y: auto;
        }

        .suggestion-item {
            padding: 8px 12px;
            cursor: pointer;
            border-bottom: 1px solid #f0f0f0;
            font-size: 13px;
        }

        .suggestion-item:hover {
            background: #f8f9fa;
        }

        .suggestion-item:last-child {
            border-bottom: none;
        }

        .relationship-context {
            font-size: 11px;
            color: #999;
            margin-top: 2px;
        }
    `;

    static properties = {
        unreadMessages: { type: Array },
        loading: { type: Boolean },
        showSuggestions: { type: String },
        suggestions: { type: Array }
    };

    constructor() {
        super();
        this.unreadMessages = [];
        this.loading = true;
        this.showSuggestions = null;
        this.suggestions = [];
    }

    connectedCallback() {
        super.connectedCallback();
        this.setupEventListeners();
    }

    setupEventListeners() {
        if (window.api && window.api.unreadMessages) {
            window.api.unreadMessages.onUnreadMessagesUpdated((event, messages) => {
                this.unreadMessages = messages;
                this.loading = false;
                this.requestUpdate();
            });

            window.api.unreadMessages.onMessagesMarkedAsReplied((event, data) => {
                console.log('Messages marked as replied:', data);
                this.requestUpdate();
            });
        }
    }

    disconnectedCallback() {
        super.disconnectedCallback();
    }

    render() {
        return html`
            <div class="unread-messages-container">
                <div class="header">
                    <h3>未读消息</h3>
                    <div class="unread-count">${this.getTotalUnreadCount()}</div>
                </div>

                ${this.loading ? this.renderLoading() : this.renderMessagesList()}

                ${this.renderStatsBar()}
            </div>
        `;
    }

    renderLoading() {
        return html`
            <div class="loading">
                正在检查未读消息...
            </div>
        `;
    }

    renderMessagesList() {
        if (this.unreadMessages.length === 0) {
            return html`
                <div class="empty-state">
                    <div class="empty-state-icon">📭</div>
                    <div>暂无未读消息</div>
                </div>
            `;
        }

        return html`
            <div class="messages-list">
                ${this.unreadMessages.map(contact => this.renderContactItem(contact))}
            </div>
        `;
    }

    renderContactItem(contact) {
        const latestMessage = contact.messages[contact.messages.length - 1];
        const priorityClass = this.getPriorityClass(contact.contact.priority);
        const priorityText = this.getPriorityText(contact.contact.priority);
        const relationshipText = this.getRelationshipText(contact.contact.relationship);

        return html`
            <div class="contact-item" @click=${() => this.handleContactClick(contact)}>
                <div class="contact-avatar">
                    ${contact.contact.name.charAt(0)}
                </div>
                <div class="contact-info">
                    <div class="contact-name">
                        ${contact.contact.name}
                        <span class="priority-badge ${priorityClass}">${priorityText}</span>
                    </div>
                    <div class="relationship-context">${relationshipText}</div>
                    <div class="latest-message">${latestMessage.message_content}</div>
                </div>
                <div class="message-count">${contact.totalUnread}</div>
                <button class="reply-button" @click=${(e) => this.handleReplyClick(e, contact)}>
                    立即回复
                </button>
                ${this.showSuggestions === contact.contact.id ? this.renderSuggestions(contact) : ''}
            </div>
        `;
    }

    renderSuggestions(contact) {
        return html`
            <div class="quick-reply-suggestions">
                ${this.suggestions.map(suggestion => html`
                    <div class="suggestion-item" @click=${() => this.handleSuggestionClick(contact, suggestion)}>
                        ${suggestion}
                    </div>
                `)}
            </div>
        `;
    }

    renderStatsBar() {
        const totalContacts = this.unreadMessages.length;
        const totalMessages = this.getTotalUnreadCount();
        const urgentCount = this.unreadMessages.filter(c => c.contact.priority === 3).length;

        return html`
            <div class="stats-bar">
                <div class="stat-item">
                    <span>👥</span>
                    <span>${totalContacts} 联系人</span>
                </div>
                <div class="stat-item">
                    <span>💬</span>
                    <span>${totalMessages} 消息</span>
                </div>
                ${urgentCount > 0 ? html`
                    <div class="stat-item">
                        <span>⚠️</span>
                        <span>${urgentCount} 紧急</span>
                    </div>
                ` : ''}
            </div>
        `;
    }

    getTotalUnreadCount() {
        return this.unreadMessages.reduce((total, contact) => total + contact.totalUnread, 0);
    }

    getPriorityClass(priority) {
        switch (priority) {
            case 3: return 'priority-urgent';
            case 2: return 'priority-important';
            default: return 'priority-normal';
        }
    }

    getPriorityText(priority) {
        switch (priority) {
            case 3: return '紧急';
            case 2: return '重要';
            default: return '普通';
        }
    }

    getRelationshipText(relationship) {
        switch (relationship) {
            case 'family': return '家人';
            case 'colleague': return '同事';
            case 'close_friend': return '密友';
            default: return '朋友';
        }
    }

    handleContactClick(contact) {
        console.log('Contact clicked:', contact.contact.name);
        // 可以在这里添加打开聊天窗口的逻辑
    }

    async handleReplyClick(event, contact) {
        event.stopPropagation();
        
        // 生成回复建议
        if (window.api && window.api.unreadMessages) {
            const suggestions = await window.api.unreadMessages.generateReplySuggestion(
                contact.contact.id, 
                contact.contact.name, 
                contact.messages[contact.messages.length - 1]
            );
            
            this.suggestions = suggestions;
            this.showSuggestions = this.showSuggestions === contact.contact.id ? null : contact.contact.id;
            this.requestUpdate();
        }
    }

    async handleSuggestionClick(contact, suggestion) {
        console.log('Suggestion clicked:', suggestion, 'for contact:', contact.contact.name);
        
        // 标记消息为已回复
        if (window.api && window.api.unreadMessages) {
            await window.api.unreadMessages.markAsReplied(contact.contact.id);
        }
        
        this.showSuggestions = null;
        this.suggestions = [];
        this.requestUpdate();
    }
}

customElements.define('unread-messages-view', UnreadMessagesView);

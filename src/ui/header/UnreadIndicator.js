import { html, css, LitElement } from '../assets/lit-core-2.7.4.min.js';

class UnreadIndicator extends LitElement {
        static get properties() {
        return {
            unreadCount: { type: Number },
            isVisible: { type: Boolean },
            contacts: { type: Array },
            platform: { type: String }
        };
    }
    
    constructor() {
        super();
        this.unreadCount = 0;
        this.isVisible = false;
        this.contacts = [];
        this.platform = 'unknown';
        console.log('[UnreadIndicator] Component created');
    }
    
    getPlatformIcon() {
        switch (this.platform.toLowerCase()) {
            case 'discord':
                return '💬';
            case 'wechat':
            case '微信':
                return '💬';
            case 'slack':
                return '💬';
            case 'gmail':
                return '📧';
            default:
                return '📱';
        }
    }
    
    static get styles() {
        return css`
            .unread-indicator {
                position: relative;
                display: inline-block;
                margin: 0 8px;
                cursor: pointer;
                transition: all 0.3s ease;
            }
            
            .indicator-icon {
                width: 24px;
                height: 24px;
                background: #4a5568;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                color: white;
                font-size: 12px;
                font-weight: bold;
                transition: all 0.3s ease;
            }
            
            .indicator-icon:hover {
                background: #2d3748;
                transform: scale(1.1);
            }
            
            .unread-badge {
                position: absolute;
                top: -6px;
                right: -6px;
                background: #e53e3e;
                color: white;
                border-radius: 10px;
                min-width: 18px;
                height: 18px;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 10px;
                font-weight: bold;
                border: 2px solid #2d3748;
                animation: pulse 2s infinite;
            }
            
            .unread-badge.hidden {
                display: none;
            }
            
            @keyframes pulse {
                0% {
                    transform: scale(1);
                }
                50% {
                    transform: scale(1.1);
                }
                100% {
                    transform: scale(1);
                }
            }
            
            .tooltip {
                position: absolute;
                bottom: 100%;
                left: 50%;
                transform: translateX(-50%);
                background: #2d3748;
                color: white;
                padding: 8px 12px;
                border-radius: 4px;
                font-size: 12px;
                white-space: nowrap;
                opacity: 0;
                visibility: hidden;
                transition: all 0.3s ease;
                margin-bottom: 8px;
                z-index: 1000;
            }
            
            .tooltip::after {
                content: '';
                position: absolute;
                top: 100%;
                left: 50%;
                transform: translateX(-50%);
                border: 5px solid transparent;
                border-top-color: #2d3748;
            }
            
            .unread-indicator:hover .tooltip {
                opacity: 1;
                visibility: visible;
            }
        `;
    }
    
    render() {
        if (!this.isVisible) {
            return html``;
        }
        
        return html`
            <div class="unread-indicator" @click="${this.handleClick}">
                <div class="indicator-icon">
                    ${this.getPlatformIcon()}
                </div>
                ${this.unreadCount > 0 ? html`
                    <div class="unread-badge">
                        ${this.unreadCount > 99 ? '99+' : this.unreadCount}
                    </div>
                ` : html`
                    <div class="unread-badge hidden"></div>
                `}
                <div class="tooltip">
                    ${this.unreadCount > 0 ? 
                        `有 ${this.unreadCount} 条未读消息` : 
                        '暂无未读消息'
                    }
                </div>
            </div>
        `;
    }
    
    handleClick() {
        // 发送事件给父组件
        this.dispatchEvent(new CustomEvent('unread-click', {
            detail: { 
                unreadCount: this.unreadCount,
                contacts: this.contacts || []
            },
            bubbles: true
        }));
    }
    
    updateUnreadCount(count) {
        console.log('[UnreadIndicator] updateUnreadCount called with:', count);
        this.unreadCount = count;
        this.isVisible = true;
    }
    
    updateUnreadData(data) {
        console.log('[UnreadIndicator] updateUnreadData called with:', data);
        this.unreadCount = data.totalUnread || 0;
        this.contacts = data.contacts || [];
        this.platform = data.platform || 'unknown';
        this.isVisible = true;
    }
    
    hide() {
        this.isVisible = false;
    }
}

customElements.define('unread-indicator', UnreadIndicator);
module.exports = UnreadIndicator;

import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  Bot,
  Check,
  Clock3,
  MessageCircle,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { WorkspaceNav } from '../components/WorkspaceSidebar'
import { aiChatApi } from '../services/api'
import './AIChat.css'

const suggestions = [
  'Analyse my spending this month',
  'What are my biggest expenses?',
  'Compare this month with last month',
  'How much did I save this month?',
]

function AIChat() {
  const { user, logout } = useAuth()
  const [conversations, setConversations] = useState([])
  const [conversationId, setConversationId] = useState(null)
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState('')
  const endRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    let active = true
    aiChatApi.conversations()
      .then(({ data }) => { if (active) setConversations(data) })
      .catch(() => { if (active) setError('Your saved conversations could not be loaded. Please refresh.') })
    return () => { active = false }
  }, [])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, isSending])

  async function openConversation(id) {
    if (isSending) return
    setIsLoading(true)
    setError('')
    try {
      const { data } = await aiChatApi.conversation(id)
      setConversationId(data.id)
      setMessages(data.messages || [])
    } catch {
      setError('This conversation could not be opened. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  function startNewConversation() {
    if (isSending) return
    setConversationId(null)
    setMessages([])
    setDraft('')
    setError('')
    inputRef.current?.focus()
  }

  async function deleteConversation(id, event) {
    event.stopPropagation()
    if (!window.confirm('Delete this conversation and its messages? This cannot be undone.')) return
    try {
      await aiChatApi.deleteConversation(id)
      setConversations((items) => items.filter((item) => item.id !== id))
      if (conversationId === id) startNewConversation()
    } catch {
      setError('The conversation could not be deleted. Please try again.')
    }
  }

  async function sendMessage(value = draft) {
    const message = value.trim()
    if (!message || isSending) return
    setError('')
    setDraft('')
    setMessages((items) => [...items, { role: 'user', content: message, optimistic: true }])
    setIsSending(true)
    try {
      const { data } = await aiChatApi.send({
        message,
        ...(conversationId ? { conversation_id: conversationId } : {}),
      })
      setConversationId(data.conversation_id)
      setMessages((items) => [...items.map((item) => item.optimistic ? { ...item, optimistic: false } : item), data.message])
      try {
        const { data: saved } = await aiChatApi.conversations()
        setConversations(saved)
      } catch {
        // The chat turn is already saved; keep the answer visible if history refresh fails.
      }
    } catch (requestError) {
      setDraft(message)
      setMessages((items) => items.filter((item) => !item.optimistic))
      setError(requestError?.response?.status === 401
        ? 'Your session has expired. Please sign in again.'
        : 'KharchaKlick could not answer that right now. Your message is back in the input so you can retry.')
    } finally {
      setIsSending(false)
      inputRef.current?.focus()
    }
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      sendMessage()
    }
  }

  const firstName = user?.name?.trim().split(/\s+/)[0] || 'there'

  return (
    <div className="chat-layout">
      <aside className="chat-sidebar">
        <Link to="/dashboard" className="chat-brand"><span className="chat-brand-mark"><Wallet size={19} /></span>KharchaKlick</Link>
        <div className="chat-workspace-nav"><div className="sidebar-label">Workspace</div><WorkspaceNav /></div>
        <button className="chat-new-button" type="button" onClick={startNewConversation}>
          <Plus size={17} /> New conversation
        </button>
        <div className="chat-history-label"><Clock3 size={14} /> Recent conversations</div>
        <div className="chat-history-list">
          {conversations.length ? conversations.map((item) => (
            <div className={`chat-history-item ${conversationId === item.id ? 'selected' : ''}`} key={item.id}>
              <button type="button" onClick={() => openConversation(item.id)} title={item.title}>
                <MessageCircle size={15} /><span>{item.title}</span>
              </button>
              <button className="chat-delete-button" type="button" aria-label={`Delete ${item.title}`} onClick={(event) => deleteConversation(item.id, event)}>
                <Trash2 size={14} />
              </button>
            </div>
          )) : <p className="chat-history-empty">Your conversations will appear here.</p>}
        </div>
        <div className="chat-sidebar-bottom">
          <div className="chat-user"><span>{user?.name?.slice(0, 1)?.toUpperCase() || 'U'}</span><div><strong>{user?.name || 'Your account'}</strong><small>Personal workspace</small></div></div>
          <button type="button" className="chat-logout" onClick={logout}>Sign out</button>
        </div>
      </aside>

      <main className="chat-main">
        <header className="chat-topbar">
          <Link to="/dashboard" className="chat-back-link"><ArrowLeft size={16} /> Overview</Link>
          <div className="chat-status"><span /> AI Finance Assistant</div>
          <span className="chat-topbar-spacer" />
        </header>

        <section className="chat-workspace">
          <div className="chat-heading">
            <span className="chat-eyebrow"><Sparkles size={14} /> YOUR FINANCIAL COPILOT</span>
            <h1>{messages.length ? 'Let’s make sense of your money.' : `Hey ${firstName}, what’s on your mind?`}</h1>
            <p>Ask questions about your transactions, spending habits, income and budgets.</p>
          </div>

          <div className="chat-transcript" aria-live="polite">
            {isLoading ? <div className="chat-loading">Loading conversation…</div> : null}
            {!messages.length && !isLoading ? (
              <div className="chat-welcome">
                <div className="chat-welcome-icon"><Bot size={25} /></div>
                <strong>Your finances, in plain English.</strong>
                <p>I'll use your recorded financial activity to answer. The numbers come from your data, not guesses.</p>
                <div className="chat-suggestions">
                  {suggestions.map((suggestion) => (
                    <button type="button" key={suggestion} onClick={() => sendMessage(suggestion)} disabled={isSending}>{suggestion}<span>↗</span></button>
                  ))}
                </div>
              </div>
            ) : messages.map((message, index) => (
              <article className={`chat-message ${message.role === 'user' ? 'from-user' : 'from-assistant'}`} key={message.id || `${message.role}-${index}`}>
                {message.role === 'assistant' && <div className="chat-message-avatar"><Sparkles size={15} /></div>}
                <div className="chat-message-content">
                  <span className="chat-message-author">{message.role === 'user' ? 'You' : 'KharchaKlick AI'}</span>
                  <p>{message.content}</p>
                </div>
                {message.role === 'user' && <div className="chat-user-check"><Check size={13} /></div>}
              </article>
            ))}
            {isSending && <div className="chat-message from-assistant"><div className="chat-message-avatar"><Sparkles size={15} /></div><div className="chat-typing"><span /><span /><span /></div></div>}
            <div ref={endRef} />
          </div>

          {error && <div className="chat-error" role="alert">{error}</div>}

          <div className="chat-composer">
            <textarea
              ref={inputRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask anything about your finances…"
              rows={2}
              maxLength={300}
              disabled={isSending}
              aria-label="Message the AI finance assistant"
            />
            <div className="chat-composer-footer">
              <span>Enter to send · Shift + Enter for a new line · {draft.length}/300</span>
              <button type="button" onClick={() => sendMessage()} disabled={!draft.trim() || isSending} aria-label="Send message">
                <Send size={17} /> Send
              </button>
            </div>
          </div>
          <p className="chat-disclaimer">AI can make mistakes. Always verify important financial decisions against your records.</p>
        </section>
      </main>
    </div>
  )
}

export default AIChat

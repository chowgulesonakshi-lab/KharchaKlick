import { useEffect, useRef, useState } from 'react'
import { Bot, MessageCircle, Minus, Plus, Send, Sparkles, X } from 'lucide-react'
import { aiChatApi } from '../services/api'
import './MitraChatWidget.css'

const suggestions = [
  'Analyse my spending this month',
  'What are my biggest expenses?',
  'Compare this month with last month',
]

export default function MitraChatWidget() {
  const [isOpen, setIsOpen] = useState(false)
  const [messages, setMessages] = useState([])
  const [conversationId, setConversationId] = useState(null)
  const [conversations, setConversations] = useState([])
  const [draft, setDraft] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState('')
  const [showHistory, setShowHistory] = useState(false)
  const inputRef = useRef(null)
  const endRef = useRef(null)

  useEffect(() => {
    if (!isOpen) return
    let active = true
    aiChatApi.conversations()
      .then(({ data }) => { if (active) setConversations(data) })
      .catch(() => { if (active) setError('Could not load saved chats.') })
    return () => { active = false }
  }, [isOpen])

  useEffect(() => {
    if (isOpen) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, isSending, isOpen])

  function startNewChat() {
    if (isSending) return
    setConversationId(null)
    setMessages([])
    setDraft('')
    setError('')
    setShowHistory(false)
    inputRef.current?.focus()
  }

  async function openConversation(id) {
    if (isSending) return
    setError('')
    try {
      const { data } = await aiChatApi.conversation(id)
      setConversationId(data.id)
      setMessages(data.messages || [])
      setShowHistory(false)
    } catch {
      setError('Could not open that conversation. Please try again.')
    }
  }

  async function sendMessage(value = draft) {
    const message = value.trim()
    if (!message || isSending) return
    setDraft('')
    setError('')
    setMessages((items) => [...items, { role: 'user', content: message, optimistic: true }])
    setIsSending(true)
    try {
      const { data } = await aiChatApi.send({
        message,
        ...(conversationId ? { conversation_id: conversationId } : {}),
      })
      setConversationId(data.conversation_id)
      setMessages((items) => [...items.map((item) => item.optimistic ? { ...item, optimistic: false } : item), data.message])
      const { data: saved } = await aiChatApi.conversations()
      setConversations(saved)
    } catch (requestError) {
      setMessages((items) => items.filter((item) => !item.optimistic))
      setDraft(message)
      setError(requestError?.response?.status === 401
        ? 'Your session expired. Please sign in again.'
        : 'Mitra could not respond. Your message is ready to retry.')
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

  return (
    <div className="mitra-widget">
      {isOpen && (
        <section className="mitra-window" aria-label="Mitra AI assistant">
          <header className="mitra-header">
            <div className="mitra-header-avatar"><Sparkles size={18} /></div>
            <div className="mitra-header-copy"><strong>Mitra</strong><span>Your KharchaKlick money companion</span></div>
            <button type="button" className="mitra-icon-button" onClick={() => setShowHistory((value) => !value)} aria-label="Chat history"><Bot size={17} /></button>
            <button type="button" className="mitra-icon-button" onClick={startNewChat} aria-label="New chat"><Plus size={18} /></button>
            <button type="button" className="mitra-icon-button" onClick={() => setIsOpen(false)} aria-label="Minimize chat"><Minus size={18} /></button>
          </header>

          {showHistory && (
            <div className="mitra-history">
              <div className="mitra-history-title">Recent conversations</div>
              {conversations.length ? conversations.map((item) => (
                <button type="button" key={item.id} onClick={() => openConversation(item.id)}>{item.title}</button>
              )) : <p>No saved conversations yet.</p>}
            </div>
          )}

          <div className="mitra-messages" aria-live="polite">
            {!messages.length ? (
              <div className="mitra-welcome">
                <div className="mitra-welcome-icon"><MessageCircle size={22} /></div>
                <strong>Hey! I'm Mitra 👋</strong>
                <p>Ask me about your spending, transactions, budgets or savings. I'll use your recorded financial activity to help.</p>
                <div className="mitra-suggestions">
                  {suggestions.map((suggestion) => <button type="button" key={suggestion} disabled={isSending} onClick={() => sendMessage(suggestion)}>{suggestion}</button>)}
                </div>
              </div>
            ) : messages.map((message, index) => (
              <article className={`mitra-message ${message.role === 'user' ? 'user' : 'assistant'}`} key={message.id || `${message.role}-${index}`}>
                {message.content}
              </article>
            ))}
            {isSending && <div className="mitra-typing"><i /><i /><i /></div>}
            <div ref={endRef} />
          </div>

          {error && <div className="mitra-error" role="alert">{error}</div>}
          <div className="mitra-composer">
            <textarea ref={inputRef} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={handleKeyDown} placeholder="Ask Mitra anything..." rows={1} maxLength={300} disabled={isSending} />
            <button type="button" onClick={() => sendMessage()} disabled={!draft.trim() || isSending} aria-label="Send message"><Send size={17} /></button>
          </div>
          <p className="mitra-disclaimer">Mitra can make mistakes. Verify important financial decisions.</p>
        </section>
      )}
      <button type="button" className={`mitra-launcher ${isOpen ? 'is-open' : ''}`} onClick={() => setIsOpen((value) => !value)} aria-label={isOpen ? 'Close Mitra chat' : 'Open Mitra chat'} title="Chat with Mitra">
        {isOpen ? <X size={23} /> : <><Sparkles size={21} /><span>Ask Mitra</span></>}
      </button>
    </div>
  )
}

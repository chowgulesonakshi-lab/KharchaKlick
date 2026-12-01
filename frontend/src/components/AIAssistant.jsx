import { useEffect, useMemo, useRef, useState } from 'react'
import { Bot, Minimize2, Plus, Send, Sparkles, X } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { aiChatApi } from '../services/api'
import { useCurrentScreenContext } from '../context/ScreenContext'
import './AIAssistant.css'

const screenNames = {
  '/dashboard': 'Overview',
  '/transactions': 'Transactions',
  '/budgets': 'Budgets',
  '/insights': 'Insights',
}

const suggestions = [
  'Summarise what I am seeing',
  'What should I pay attention to?',
  'How can I improve my spending?',
]

export default function AIAssistant() {
  const location = useLocation()
  const pageContext = useCurrentScreenContext()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [messages, setMessages] = useState([])
  const [conversationId, setConversationId] = useState(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const transcriptRef = useRef(null)
  const inputRef = useRef(null)

  const screenContext = useMemo(() => {
    const screen = screenNames[location.pathname] || 'KharchaKlick'
    const params = new URLSearchParams(location.search)
    const activeFilters = [...params.entries()]
      .filter(([key]) => !['token'].includes(key))
      .map(([key, value]) => `${key}: ${value}`)
      .join(', ')
    const pageData = JSON.stringify(pageContext || {}).slice(0, 450)
    return pageData && pageData !== '{}' ? `${screen} page. Visible page data: ${pageData}. ${activeFilters ? `Active URL filters: ${activeFilters}` : ''}`.slice(0, 600) : (activeFilters ? `${screen} page. Active URL filters: ${activeFilters}` : `${screen} page`)
  }, [location.pathname, location.search, pageContext])

  useEffect(() => {
    transcriptRef.current?.scrollTo({ top: transcriptRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, sending, open])

  async function sendMessage(value = draft) {
    const message = value.trim()
    if (!message || sending) return
    setError('')
    setDraft('')
    setMessages((items) => [...items, { role: 'user', content: message }])
    setSending(true)
    try {
      const { data } = await aiChatApi.send({
        message,
        screen_context: screenContext,
        ...(conversationId ? { conversation_id: conversationId } : {}),
      })
      setConversationId(data.conversation_id)
      setMessages((items) => [...items, { role: 'assistant', content: data.message.content }])
    } catch (requestError) {
      setDraft(message)
      setMessages((items) => items.slice(0, -1))
      setError(requestError?.response?.status === 401
        ? 'Your session has expired. Please sign in again.'
        : 'I could not get an answer just now. Your message is ready to retry.')
    } finally {
      setSending(false)
      inputRef.current?.focus()
    }
  }

  function startNewChat() {
    if (sending) return
    setMessages([])
    setConversationId(null)
    setDraft('')
    setError('')
    inputRef.current?.focus()
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      sendMessage()
    }
  }

  return (
    <div className="kk-ai-assistant">
      {open && (
        <section className="kk-ai-panel" aria-label="KharchaKlick AI assistant">
          <header className="kk-ai-header">
            <div className="kk-ai-brand-icon"><Sparkles size={18} /></div>
            <div className="kk-ai-heading">
              <strong>KharchaKlick AI</strong>
              <span><i /> Looking at: {screenNames[location.pathname] || 'your workspace'}</span>
            </div>
            <button type="button" className="kk-ai-icon-button" onClick={startNewChat} title="New conversation" aria-label="New conversation"><Plus size={17} /></button>
            <button type="button" className="kk-ai-icon-button" onClick={() => setOpen(false)} title="Minimise assistant" aria-label="Minimise assistant"><Minimize2 size={17} /></button>
          </header>

          <div className="kk-ai-transcript" ref={transcriptRef} aria-live="polite">
            {!messages.length && (
              <div className="kk-ai-welcome">
                <div className="kk-ai-welcome-icon"><Bot size={24} /></div>
                <strong>Your finance assistant is here.</strong>
                <p>I know which KharchaKlick page you're viewing and can answer questions using your saved financial records.</p>
                <div className="kk-ai-suggestions">
                  {suggestions.map((item) => <button type="button" key={item} onClick={() => sendMessage(item)} disabled={sending}>{item}</button>)}
                </div>
              </div>
            )}
            {messages.map((item, index) => (
              <article className={`kk-ai-message ${item.role}`} key={index}>
                <span>{item.role === 'user' ? 'You' : 'AI'}</span>
                <p>{item.content}</p>
              </article>
            ))}
            {sending && <div className="kk-ai-typing">Thinking…</div>}
          </div>

          {error && <p className="kk-ai-error" role="alert">{error}</p>}
          <form className="kk-ai-composer" onSubmit={(event) => { event.preventDefault(); sendMessage() }}>
            <textarea
              ref={inputRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about this page or your finances…"
              rows={2}
              maxLength={300}
              disabled={sending}
              aria-label="Ask KharchaKlick AI"
            />
            <button type="submit" disabled={!draft.trim() || sending} aria-label="Send message"><Send size={17} /></button>
          </form>
          <p className="kk-ai-disclaimer">Answers use your account's financial records. Verify important decisions.</p>
        </section>
      )}

      <button
        type="button"
        className={`kk-ai-launcher ${open ? 'is-open' : ''}`}
        onClick={() => setOpen((value) => !value)}
        aria-label={open ? 'Close AI assistant' : 'Open AI assistant'}
        aria-expanded={open}
      >
        {open ? <X size={23} /> : <><Sparkles size={20} /><span>Ask AI</span></>}
      </button>
    </div>
  )
}

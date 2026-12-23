import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Wallet, Sparkles, ShieldCheck, ChartNoAxesCombined, ReceiptText } from 'lucide-react'
import './Auth.css'
import { useAuth } from '../context/AuthContext'

function getErrorMessage(error) {
  const detail = error.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) return detail.map((item) => item.msg).join(', ')
  return 'Unable to sign in right now. Check your connection and try again.'
}

function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const updateField = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)
    try {
      await login({ email: form.email.trim(), password: form.password })
      navigate('/dashboard', { replace: true })
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-showcase">
        <div className="brand"><span className="brand-mark"><Wallet size={21} /></span><span>KharchaKlick</span></div>
        <div className="showcase-copy">
          <span className="showcase-eyebrow"><Sparkles size={14} /> YOUR MONEY, WITH A LITTLE MORE MAGIC</span>
          <h1>Feel good about<br /><em>where it goes.</em></h1>
          <p>Less money guesswork. More little wins. Get a clearer picture of your everyday spending, all in one place.</p>
        </div>
        <div className="auth-art" aria-hidden="true">
          <div className="auth-art-orbit" />
          <div className="auth-art-card auth-art-main"><div className="auth-art-card-top"><span>THIS MONTH</span><span className="auth-art-live">● IN FOCUS</span></div><strong>₹ 24,850</strong><small>Money in your corner</small><div className="auth-art-bars"><i /><i /><i /><i /><i /><i /><i /></div></div>
          <div className="auth-art-card auth-art-float"><span className="auth-art-receipt"><ReceiptText size={17} /></span><div><b>Little details add up.</b><small>Everyday spending, made clear.</small></div><span className="auth-art-check">↗</span></div>
          <span className="auth-art-spark auth-spark-one">✳</span><span className="auth-art-spark auth-spark-two">✦</span>
        </div>
        <div className="showcase-note"><ShieldCheck size={15} /> Your finances stay yours. Your next step starts here.</div>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <div className="brand"><span className="brand-mark"><Wallet size={21} /></span><span>KharchaKlick</span></div>
          <span className="eyebrow">Welcome back</span>
          <h2>Sign in to your account</h2>
          <p className="auth-subtitle">Pick up right where you left off. Your finances are waiting.</p>

          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="email">Email address</label>
              <input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={updateField} required />
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <input id="password" name="password" type="password" autoComplete="current-password" placeholder="Enter your password" value={form.password} onChange={updateField} required />
            </div>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="primary-button" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in...' : 'Sign in'} {!isSubmitting && <ArrowRight size={17} />}
            </button>
          </form>
          <p className="auth-switch">New to KharchaKlick? <Link to="/register">Create an account</Link></p>
        </div>
      </section>
    </main>
  )
}

export default Login

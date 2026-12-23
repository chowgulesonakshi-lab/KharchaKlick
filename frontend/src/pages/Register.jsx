import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Wallet, Sparkles, ShieldCheck, ChartNoAxesCombined, ReceiptText } from 'lucide-react'
import './Auth.css'
import { useAuth } from '../context/AuthContext'

function getErrorMessage(error) {
  const detail = error.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) return detail.map((item) => item.msg).join(', ')
  return 'Unable to create your account right now. Check your connection and try again.'
}

function Register() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '' })
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const updateField = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')

    if (form.password.length < 6) {
      setError('Your password must contain at least 6 characters.')
      return
    }
    if (form.password !== form.confirmPassword) {
      setError('Your passwords do not match.')
      return
    }

    setIsSubmitting(true)
    try {
      await register({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
      })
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
          <span className="showcase-eyebrow"><Sparkles size={14} /> A FRESH START WITH YOUR FINANCES</span>
          <h1>Make room for<br /><em>money clarity.</em></h1>
          <p>Build a better relationship with your everyday money. One clear choice, one small win at a time.</p>
        </div>
        <div className="auth-art" aria-hidden="true">
          <div className="auth-art-orbit" />
          <div className="auth-art-card auth-art-main"><div className="auth-art-card-top"><span>YOUR MONEY SPACE</span><span className="auth-art-live">● READY</span></div><strong>Start with clarity.</strong><small>A simple view of what matters.</small><div className="auth-art-bars"><i /><i /><i /><i /><i /><i /><i /></div></div>
          <div className="auth-art-card auth-art-float"><span className="auth-art-receipt"><ChartNoAxesCombined size={17} /></span><div><b>Progress, not pressure.</b><small>Your pace. Your priorities.</small></div><span className="auth-art-check">✳</span></div>
          <span className="auth-art-spark auth-spark-one">✳</span><span className="auth-art-spark auth-spark-two">✦</span>
        </div>
        <div className="showcase-note"><ShieldCheck size={15} /> A more thoughtful way to manage your money.</div>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <div className="brand"><span className="brand-mark"><Wallet size={21} /></span><span>KharchaKlick</span></div>
          <span className="eyebrow">Get started</span>
          <h2>Create your account</h2>
          <p className="auth-subtitle">Set up your account and take the first step toward clearer finances.</p>

          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="name">Full name</label>
              <input id="name" name="name" type="text" autoComplete="name" placeholder="Your name" value={form.name} onChange={updateField} maxLength={100} required />
            </div>
            <div className="field">
              <label htmlFor="email">Email address</label>
              <input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={updateField} required />
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <input id="password" name="password" type="password" autoComplete="new-password" placeholder="At least 6 characters" value={form.password} onChange={updateField} minLength={6} maxLength={128} required />
            </div>
            <div className="field">
              <label htmlFor="confirmPassword">Confirm password</label>
              <input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" placeholder="Re-enter your password" value={form.confirmPassword} onChange={updateField} required />
            </div>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="primary-button" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating account...' : 'Create account'} {!isSubmitting && <ArrowRight size={17} />}
            </button>
          </form>
          <p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>
        </div>
      </section>
    </main>
  )
}

export default Register

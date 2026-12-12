import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Bot, CalendarDays, Check, Goal, LoaderCircle, PiggyBank, Plus, Sparkles, Target, Trash2, TrendingUp, Wallet   FlaskConical,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { aiChatApi, financeApi } from '../services/api'
import './SavingsCoach.css'

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const localDate = (date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
const today = () => localDate(new Date())
const defaultTargetDate = () => {
  const date = new Date()
  date.setMonth(date.getMonth() + 3)
  return localDate(date)
}
const monthCount = (targetDate) => {
  const now = new Date()
  const target = new Date(`${targetDate}T12:00:00`)
  return Math.max(1, (target.getFullYear() - now.getFullYear()) * 12 + target.getMonth() - now.getMonth() + (target.getDate() > now.getDate() ? 1 : 0))
}

export default function SavingsCoach() {
  const { user } = useAuth()
  const [goals, setGoals] = useState([])
  const [name, setName] = useState('')
  const [targetAmount, setTargetAmount] = useState('')
  const [targetDate, setTargetDate] = useState(defaultTargetDate)
  const [contributions, setContributions] = useState({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [busyGoal, setBusyGoal] = useState(null)
  const [coachGoal, setCoachGoal] = useState(null)
  const [coachAnswers, setCoachAnswers] = useState({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function loadGoals() {
    setLoading(true)
    setError('')
    try {
      const { data } = await financeApi.savingsGoals()
      setGoals(data)
    } catch (requestError) {
      setError(requestError?.response?.data?.detail || 'Could not load your savings goals.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadGoals() }, [])

  async function createGoal(event) {
    event.preventDefault()
    const amount = Number(targetAmount)
    if (!name.trim() || !Number.isFinite(amount) || amount <= 0 || !targetDate || targetDate < today()) {
      setError('Enter a goal name, a valid target amount and a future target date.')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const { data } = await financeApi.createSavingsGoal({ name: name.trim(), target_amount: amount, target_date: targetDate })
      setGoals((current) => [...current, data].sort((a, b) => a.target_date.localeCompare(b.target_date)))
      setName('')
      setTargetAmount('')
      setTargetDate(defaultTargetDate())
      setNotice('Your savings goal has been created.')
    } catch (requestError) {
      setError(requestError?.response?.data?.detail || 'Could not create this goal.')
    } finally {
      setSaving(false)
    }
  }

  async function addContribution(event, goal) {
    event.preventDefault()
    const amount = Number(contributions[goal.id])
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Enter a contribution greater than ₹0.')
      return
    }
    setBusyGoal(goal.id)
    setError('')
    setNotice('')
    try {
      const { data } = await financeApi.addSavingsContribution(goal.id, { amount })
      setGoals((current) => current.map((item) => item.id === goal.id ? data : item))
      setContributions((current) => ({ ...current, [goal.id]: '' }))
      setNotice(`Added ${currency.format(amount)} to ${goal.name}.`)
    } catch (requestError) {
      setError(requestError?.response?.data?.detail || 'Could not record this contribution.')
    } finally {
      setBusyGoal(null)
    }
  }

  async function askMitra(goal) {
    setCoachGoal(goal.id)
    setError('')
    setNotice('')
    try {
      const remaining = Math.max(0, Math.ceil(Number(goal.remaining_amount)))
      const months = monthCount(goal.target_date)
      const message = `Assess my savings goal. I need to save ₹${remaining.toLocaleString('en-IN')} over ${months} months. Total goal ₹${Math.ceil(Number(goal.target_amount)).toLocaleString('en-IN')}; already saved ₹${Math.ceil(Number(goal.saved_amount)).toLocaleString('en-IN')}. Check my recorded income and expenses and give 3 realistic tips. Do not treat my full balance as disposable.`
      if (message.length > 300) throw new Error('The savings details are too long for Mitra. Please try again.')
      const { data } = await aiChatApi.send({ message })
      const answer = data?.message?.content
      if (!answer) throw new Error('Mitra returned an empty response. Please try again.')
      setCoachAnswers((current) => ({ ...current, [goal.id]: answer }))
    } catch (requestError) {
      setError(requestError?.response?.data?.detail || requestError.message || 'Mitra is unavailable right now. Please try again.')
    } finally {
      setCoachGoal(null)
    }
  }

  async function deleteGoal(goal) {
    if (!window.confirm(`Delete “${goal.name}” and its contribution history?`)) return
    setBusyGoal(goal.id)
    setError('')
    try {
      await financeApi.deleteSavingsGoal(goal.id)
      setGoals((current) => current.filter((item) => item.id !== goal.id))
      setNotice(`“${goal.name}” was deleted.`)
    } catch (requestError) {
      setError(requestError?.response?.data?.detail || 'Could not delete this goal.')
    } finally {
      setBusyGoal(null)
    }
  }

  const totals = useMemo(() => goals.reduce((result, goal) => ({
    target: result.target + Number(goal.target_amount),
    saved: result.saved + Number(goal.saved_amount),
    remaining: result.remaining + Number(goal.remaining_amount),
  }), { target: 0, saved: 0, remaining: 0 }), [goals])

  const initials = user?.name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'U'

  return (
    <div className="dashboard-layout savings-coach-layout">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark"><Wallet size={21} /></span><span>KharchaKlick</span></div>
        <div className="sidebar-label">Workspace</div>
        <Link className="sidebar-link" to="/dashboard"><Wallet size={18} /><span>Overview</span></Link>
        <Link className="sidebar-link" to="/transactions"><TrendingUp size={18} /><span>Transactions</span></Link>
        <Link className="sidebar-link" to="/budgets"><PiggyBank size={18} /><span>Budgets</span></Link>
        <Link className="sidebar-link" to="/insights"><Sparkles size={18} /><span>Insights</span></Link>
        <Link className="sidebar-link active" to="/savings-coach"><Target size={18} /><span>Savings Goals</span></Link>
        <Link className="sidebar-link" to="/what-if"><FlaskConical size={18} /><span>What-if Simulator</span></Link>
        <div className="sidebar-footer">Your money, understood.<br />Small steps. Better habits.</div>
      </aside>
      <main className="dashboard-main">
        <header className="topbar">
          <Link className="savings-back" to="/dashboard"><ArrowLeft size={17} /> Back to overview</Link>
          <div className="user-menu"><span className="user-avatar">{initials}</span><span className="user-name">{user?.name || 'Your account'}</span></div>
        </header>
        <section className="dashboard-content savings-content goals-content">
          <div className="savings-hero">
            <span className="eyebrow"><Target size={14} /> MAKE YOUR PLANS REAL</span>
            <h1>Save towards something meaningful.</h1>
            <p>Create goals, record every contribution and see how close you are. Your progress stays saved to your account.</p>
            <div className="goal-budget-explainer"><strong>Goals are different from budgets</strong><span>A budget caps what you spend each month. A savings goal tracks how much you want to build by a date. Contributions are progress records, not bank transfers.</span></div>
          </div>

          <div className="goals-overview">
            <article className="goals-overview-card"><span><Target size={17} /> Total target</span><strong>{currency.format(totals.target)}</strong><small>Across {goals.length} {goals.length === 1 ? 'goal' : 'goals'}</small></article>
            <article className="goals-overview-card highlight"><span><PiggyBank size={17} /> Saved so far</span><strong>{currency.format(totals.saved)}</strong><small>Contributions you have recorded</small></article>
            <article className="goals-overview-card"><span><TrendingUp size={17} /> Still to save</span><strong>{currency.format(totals.remaining)}</strong><small>Remaining across active goals</small></article>
          </div>

          <div className="goals-layout">
            <section className="panel savings-form-panel goal-create-panel">
              <div className="savings-panel-title"><span className="savings-icon"><Plus size={21} /></span><div><h2>Create a savings goal</h2><p>Give your goal a name, amount and deadline.</p></div></div>
              <form onSubmit={createGoal} className="savings-form">
                <label htmlFor="goal-name">What are you saving for?</label>
                <input className="goal-text-input" id="goal-name" type="text" maxLength="100" placeholder="e.g. New laptop, trip, emergency fund" value={name} onChange={(event) => setName(event.target.value)} required />
                <label htmlFor="goal-amount">Target amount</label>
                <div className="savings-amount-input"><span>₹</span><input id="goal-amount" type="number" min="1" step="0.01" inputMode="decimal" placeholder="25,000" value={targetAmount} onChange={(event) => setTargetAmount(event.target.value)} required /></div>
                <label htmlFor="goal-date">When do you want to reach it?</label>
                <input className="goal-text-input" id="goal-date" type="date" min={today()} value={targetDate} onChange={(event) => setTargetDate(event.target.value)} required />
                {targetAmount > 0 && targetDate && <div className="savings-monthly-target"><span>Suggested monthly pace</span><strong>{currency.format(Number(targetAmount) / monthCount(targetDate))}</strong></div>}
                <button className="primary-button savings-submit" type="submit" disabled={saving}>{saving ? <><LoaderCircle className="spin" size={17} /> Creating goal...</> : <><Plus size={17} /> Create goal</>}</button>
              </form>
              <p className="savings-disclaimer">Recording a contribution updates this goal's progress. It does not move money between bank accounts.</p>
            </section>

            <section className="goals-list-section">
              <div className="goals-section-heading"><div><span className="eyebrow">YOUR SAVINGS JOURNEY</span><h2>Your goals</h2><p>Keep your momentum, one contribution at a time.</p></div><span className="goals-count">{goals.length} {goals.length === 1 ? 'goal' : 'goals'}</span></div>
              {error && <div className="savings-error goals-message" role="alert">{error}</div>}
              {notice && <div className="goals-notice" role="status"><Check size={15} />{notice}</div>}
              {loading ? <div className="panel goals-empty"><LoaderCircle className="spin" size={24} /><p>Loading your goals...</p></div> : goals.length === 0 ? (
                <div className="panel goals-empty"><div className="savings-empty-icon"><Goal size={25} /></div><strong>Your first goal starts here.</strong><p>Create a goal on the left. Add contributions as you save and watch your progress grow.</p></div>
              ) : (
                <div className="goals-card-list">
                  {goals.map((goal) => {
                    const progress = Math.min(100, Number(goal.progress_percentage || 0))
                    const months = monthCount(goal.target_date)
                    const monthly = Number(goal.remaining_amount) / months
                    return (
                      <article className="panel goal-card" key={goal.id}>
                        <div className="goal-card-heading">
                          <div className="goal-card-icon"><Target size={19} /></div>
                          <div className="goal-card-title"><h3>{goal.name}</h3><span><CalendarDays size={13} /> Target · {new Date(`${goal.target_date}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
                          <button className="goal-delete" type="button" onClick={() => deleteGoal(goal)} disabled={busyGoal === goal.id} aria-label={`Delete ${goal.name}`}><Trash2 size={16} /></button>
                        </div>
                        <div className="goal-amount-line"><strong>{currency.format(Number(goal.saved_amount))}</strong><span>of {currency.format(Number(goal.target_amount))}</span><b>{progress.toFixed(0)}%</b></div>
                        <div className="goal-progress"><span style={{ width: `${progress}%` }} /></div>
                        <div className="goal-card-meta"><span>{currency.format(Number(goal.remaining_amount))} left</span><span>{currency.format(monthly)} / month to stay on pace</span></div>
                        {goal.status === 'completed' ? (
                          <div className="goal-complete"><Check size={16} /> Goal reached. Nicely done!</div>
                        ) : (
                          <form className="goal-contribution-form" onSubmit={(event) => addContribution(event, goal)}>
                            <label htmlFor={`contribution-${goal.id}`}>Add a contribution</label>
                            <div className="goal-contribution-controls"><div className="savings-amount-input"><span>₹</span><input id={`contribution-${goal.id}`} type="number" min="0.01" step="0.01" placeholder="Amount" value={contributions[goal.id] || ''} onChange={(event) => setContributions((current) => ({ ...current, [goal.id]: event.target.value }))} /></div><button className="primary-button" type="submit" disabled={busyGoal === goal.id}>{busyGoal === goal.id ? <LoaderCircle className="spin" size={16} /> : <><Plus size={16} /> Add</>}</button></div>
                          </form>
                        )}
                        <button className="goal-mitra-button" type="button" onClick={() => askMitra(goal)} disabled={coachGoal === goal.id}>
                          {coachGoal === goal.id ? <LoaderCircle className="spin" size={15} /> : <Bot size={15} />} {coachGoal === goal.id ? 'Mitra is reviewing...' : 'Ask Mitra for advice'}
                        </button>
                        {coachAnswers[goal.id] && <div className="goal-mitra-advice"><strong>Mitra's suggestions</strong>{coachAnswers[goal.id].split(/\r?\n/).filter(Boolean).map((line, index) => <p key={index}>{line}</p>)}</div>}
                        {goal.contributions?.length > 0 && <div className="goal-history"><span>Recent contributions</span>{goal.contributions.slice(0, 3).map((item) => <div key={item.id}><span>{item.note || new Date(item.contributed_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span><strong>+{currency.format(Number(item.amount))}</strong></div>)}</div>}
                      </article>
                    )
                  })}
                </div>
              )}
            </section>
          </div>
        </section>
      </main>
    </div>
  )
}

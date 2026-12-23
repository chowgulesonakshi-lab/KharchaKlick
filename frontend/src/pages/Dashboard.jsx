import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import {
  ArrowDownLeft, ArrowUpRight, ArrowUpRight as ArrowOut, ArrowRight,
  Bell, CalendarDays, ChevronDown, CircleAlert, Clock3, CreditCard,
  LayoutDashboard, LogOut, Plus, ReceiptText, Sparkles, Wallet,
} from 'lucide-react'
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { useAuth } from '../context/AuthContext'
import { financeApi } from '../services/api'
import './Dashboard.css'

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
})
const compactCurrency = (value) => {
  const amount = Number(value || 0)
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1)}L`
  if (amount >= 1000) return `₹${(amount / 1000).toFixed(1)}k`
  return `₹${amount.toFixed(0)}`
}
const dateLabel = (value) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

function Dashboard() {
  const { user, logout } = useAuth()
  const [summary, setSummary] = useState(null)
  const [monthly, setMonthly] = useState(null)
  const [transactions, setTransactions] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [period, setPeriod] = useState('6')
  const [showBalance, setShowBalance] = useState(true)

  const firstName = user?.name?.trim().split(/\s+/)[0] || 'there'
  const initials = user?.name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'U'
  const monthName = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })

  const loadDashboard = useCallback(async () => {
    setError('')
    try {
      const [summaryResult, monthlyResult, transactionResult] = await Promise.all([
        financeApi.summary({ period: 'monthly' }),
        financeApi.monthly({ months: 6 }),
        financeApi.transactions({ page: 1, page_size: 5 }),
      ])
      setSummary(summaryResult.data)
      setMonthly(monthlyResult.data)
      const data = transactionResult.data
      setTransactions(Array.isArray(data) ? data : data.items || data.transactions || [])
    } catch {
      setError('Your overview could not load. Please refresh and try again.')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    const refresh = () => {
      if (active) {
        setIsLoading(true)
        loadDashboard()
      }
    }
    refresh()
    // Keep the overview in sync after mutations and when returning to an open tab.
    window.addEventListener('kharchaklick:transactions-changed', refresh)
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      active = false
      window.removeEventListener('kharchaklick:transactions-changed', refresh)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [loadDashboard])

  const chartData = useMemo(() => {
    const history = monthly?.history || []
    return history.slice(-Number(period))
  }, [monthly, period])

  const income = Number(summary?.total_income || 0)
  const expenses = Number(summary?.total_expenses || 0)
  const balance = Number(summary?.net_balance ?? income - expenses)
  const hasIncome = income > 0
  const overspent = expenses > income
  const spentRatio = hasIncome ? Math.min(100, Math.round((expenses / income) * 100)) : expenses > 0 ? 100 : 0
  const remainingAmount = income - expenses

  return (
    <div className="kk-dashboard">
      <aside className="kk-sidebar">
        <Link to="/dashboard" className="brand kk-brand">
          <span className="brand-mark kk-brand-icon"><Wallet size={21} strokeWidth={2.5} /></span>
          <span>KharchaKlick</span>
        </Link>
        <div className="kk-side-caption">YOUR SPACE</div>
        <nav className="kk-nav">
          <NavLink end className={({ isActive }) => `kk-nav-link${isActive ? " is-active" : ""}`} to="/dashboard"><LayoutDashboard size={18} />Overview</NavLink>
          <NavLink className={({ isActive }) => `kk-nav-link${isActive ? " is-active" : ""}`} to="/transactions"><ReceiptText size={18} />Transactions</NavLink>
          <NavLink className={({ isActive }) => `kk-nav-link${isActive ? " is-active" : ""}`} to="/budgets"><CreditCard size={18} />Budgets</NavLink>
        </nav>
        <div className="kk-sidebar-bottom">
          <div className="kk-side-promo">
            <span className="kk-promo-spark"><Sparkles size={17} /></span>
            <strong>Little by little.</strong>
            <p>Better money habits start with knowing where you stand.</p>
          </div>
          <div className="kk-profile">
            <div className="kk-avatar">{initials}</div>
            <div className="kk-profile-copy"><strong>{user?.name || 'Your account'}</strong><span>Personal space</span></div>
            <button className="kk-logout" onClick={logout} aria-label="Sign out" title="Sign out"><LogOut size={17} /></button>
          </div>
        </div>
      </aside>

      <main className="kk-main">
        <header className="kk-topbar">
          <div className="kk-breadcrumb">Workspace <span>/</span> <strong>Overview</strong></div>
          <div className="kk-top-actions">
            <span className="kk-date"><CalendarDays size={15} />{monthName}</span>
            <span className="kk-notification" aria-hidden="true"><Bell size={18} /><i /></span>
            <div className="kk-top-avatar">{initials}</div>
          </div>
        </header>

        <div className="kk-content">
          <section className="kk-welcome">
            <div>
              <div className="kk-kicker"><span /> YOUR MONEY, YOUR MOMENT</div>
              <h1>Hey {firstName},<br /><em>looking good.</em> <span className="kk-wave">✳</span></h1>
              <p>A little clarity goes a long way. Here's your money story this month.</p>
            </div>
            <div className="kk-welcome-art" aria-hidden="true">
              <div className="kk-art-orbit kk-orbit-one" /><div className="kk-art-orbit kk-orbit-two" />
              <div className="kk-art-sun">₹</div><span className="kk-art-star">✳</span><span className="kk-art-spark">✦</span>
              <span className="kk-art-note">MONEY<br />IN MOTION</span>
            </div>
          </section>

          {error && <div className="kk-error" role="alert"><CircleAlert size={18} />{error}</div>}

          <section className="kk-balance-grid">
            <article className="kk-balance-card">
              <div className="kk-card-topline"><span className="kk-card-label">YOUR NET BALANCE</span><button type="button" className="kk-visibility" onClick={() => setShowBalance(v => !v)}>{showBalance ? 'Hide amount' : 'Show amount'} <ChevronDown size={14} /></button></div>
              <div className="kk-balance-amount">{isLoading ? '—' : showBalance ? currency.format(balance) : '••••••••'}</div>
              <div className="kk-balance-foot"><span><i /> Income minus expenses this month</span><span className="kk-balance-chip">● LIVE OVERVIEW</span></div>
              <div className="kk-balance-decoration">₹</div>
            </article>
            <article className="kk-flow-card">
              <div className="kk-flow-heading"><span>YOUR CASH FLOW</span><span className="kk-flow-period">THIS MONTH</span></div>
              <div className="kk-flow-row"><span className="kk-flow-icon income"><ArrowDownLeft size={17} /></span><div><small>Money in</small><strong>{isLoading ? '—' : currency.format(income)}</strong></div><span className="kk-flow-tag">IN</span></div>
              <div className="kk-flow-row"><span className="kk-flow-icon expense"><ArrowUpRight size={17} /></span><div><small>Money out</small><strong>{isLoading ? '—' : currency.format(expenses)}</strong></div><span className="kk-flow-tag out">OUT</span></div>
              <div className={`kk-flow-meter${overspent || (!hasIncome && expenses > 0) ? " is-over" : ""}`}><span style={{ width: `${spentRatio}%` }} /></div>
              <div className="kk-flow-foot"><span>{hasIncome ? `${spentRatio}% of income spent` : expenses > 0 ? "Expenses recorded · no income recorded" : "No activity yet"}</span><span>{hasIncome ? remainingAmount > 0 ? `${Math.round((remainingAmount / income) * 100)}% left` : remainingAmount === 0 ? "Fully spent" : `${currency.format(Math.abs(remainingAmount))} over income` : expenses > 0 ? "No income left" : "—"}</span></div>
            </article>
          </section>

          <section className="kk-stat-row">
            <article className="kk-stat"><span className="kk-stat-icon lavender"><ArrowDownLeft size={17} /></span><div><small>TOTAL INCOME</small><strong>{isLoading ? '—' : currency.format(income)}</strong></div><span className="kk-stat-mark">↗</span></article>
            <article className="kk-stat"><span className="kk-stat-icon peach"><ArrowUpRight size={17} /></span><div><small>TOTAL SPENT</small><strong>{isLoading ? '—' : currency.format(expenses)}</strong></div><span className="kk-stat-mark">↗</span></article>
            <article className="kk-stat"><span className="kk-stat-icon mint"><ReceiptText size={17} /></span><div><small>TRANSACTIONS</small><strong>{isLoading ? '—' : Number(summary?.transaction_count || 0).toLocaleString('en-IN')}</strong></div><span className="kk-stat-mark">↗</span></article>
          </section>

          <section className="kk-lower-grid">
            <article className="kk-chart-card">
              <div className="kk-section-head">
                <div><span className="kk-section-eyebrow">THE BIG PICTURE</span><h2>Your money rhythm<span>.</span></h2><p>Income and spending, over time.</p></div>
                <div className="kk-period-switch" aria-label="Chart period">
                  <button type="button" className={period === '3' ? 'selected' : ''} onClick={() => setPeriod('3')}>3M</button>
                  <button type="button" className={period === '6' ? 'selected' : ''} onClick={() => setPeriod('6')}>6M</button>
                </div>
              </div>
              {isLoading ? <div className="kk-chart-empty">Gathering your money story…</div> : chartData.length ? (
                <div className="kk-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}>
                      <defs>
                        <linearGradient id="kkIncomeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#B9E66D" stopOpacity={0.48} /><stop offset="95%" stopColor="#B9E66D" stopOpacity={0.02} /></linearGradient>
                        <linearGradient id="kkExpenseFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#F5A27F" stopOpacity={0.28} /><stop offset="95%" stopColor="#F5A27F" stopOpacity={0.01} /></linearGradient>
                      </defs>
                      <CartesianGrid stroke="#eeeae3" strokeDasharray="3 6" vertical={false} />
                      <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#8d8b83', fontSize: 11 }} />
                      <YAxis axisLine={false} tickLine={false} tickFormatter={compactCurrency} tick={{ fill: '#8d8b83', fontSize: 10 }} />
                      <Tooltip formatter={(value) => currency.format(Number(value || 0))} contentStyle={{ borderRadius: 14, border: '1px solid #e9e3d9', boxShadow: '0 12px 35px rgba(42,38,30,.12)', fontSize: 12 }} />
                      <Area type="monotone" dataKey="income" name="Income" stroke="#6F9C3F" strokeWidth={3} fill="url(#kkIncomeFill)" activeDot={{ r: 6, strokeWidth: 0 }} />
                      <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#E28A68" strokeWidth={3} fill="url(#kkExpenseFill)" activeDot={{ r: 6, strokeWidth: 0 }} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : <div className="kk-chart-empty">Your money rhythm will appear here once you add a few transactions.</div>}
              <div className="kk-chart-legend"><span><i className="legend-in" /> Money in</span><span><i className="legend-out" /> Money out</span><span className="kk-chart-caption">Hover to explore</span></div>
            </article>

            <article className="kk-recent-card">
              <div className="kk-section-head kk-recent-head"><div><span className="kk-section-eyebrow">FRESH OFF THE FEED</span><h2>Recent activity<span>.</span></h2><p>Your latest money moves.</p></div><Link to="/transactions" className="kk-view-all" aria-label="View all transactions"><ArrowOut size={18} /></Link></div>
              {isLoading ? <div className="kk-activity-empty">Loading your activity…</div> : transactions.length ? (
                <div className="kk-activity-list">{transactions.slice(0, 5).map((item) => {
                  const positive = item.transaction_type === 'income'
                  return <div className="kk-activity" key={item.id}>
                    <span className={`kk-activity-icon ${positive ? 'in' : 'out'}`}>{positive ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}</span>
                    <div className="kk-activity-copy"><strong>{item.description}</strong><small>{item.category} · {dateLabel(item.transaction_date)}</small></div>
                    <strong className={`kk-activity-amount ${positive ? 'positive' : 'negative'}`}>{positive ? '+' : '−'}{currency.format(Number(item.amount || 0))}</strong>
                  </div>
                })}</div>
              ) : <div className="kk-activity-empty">Your first money move is waiting. Add a transaction to get started.</div>}
              <Link to="/transactions" className="kk-all-activity">See all activity <ArrowRight size={15} /></Link>
            </article>
          </section>

          <section className="kk-bottom-cta">
            <div className="kk-cta-symbol">✳</div><div><strong>Make your next money move.</strong><span>Small steps. Better habits. Your pace.</span></div>
            <Link to="/transactions" className="kk-cta-button">Add a transaction <ArrowOut size={16} /></Link>
          </section>
          <footer className="kk-footer"><span>KHARCHAKLICK © {new Date().getFullYear()}</span><span>Made for a clearer money life <b>✳</b></span></footer>
        </div>
      </main>
    </div>
  )
}

export default Dashboard

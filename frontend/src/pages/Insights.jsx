import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle, ArrowDownLeft, ArrowUpRight, BarChart3, ChartNoAxesCombined,
  Lightbulb, LayoutDashboard, LogOut, PiggyBank, ReceiptText, ShieldCheck,
  Sparkles, Wallet,
} from 'lucide-react'
import {
  Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import { useAuth } from '../context/AuthContext'
import { financeApi } from '../services/api'
import './Insights.css'

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

const compactCurrency = (value) => {
  const amount = Number(value || 0)
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1)}L`
  if (amount >= 1000) return `₹${(amount / 1000).toFixed(1)}k`
  return `₹${amount.toFixed(0)}`
}

const chartColors = ['#6eaa7b', '#e7a17c', '#8a9bd2', '#d3b36f', '#9a83bd', '#70aaa8', '#d98291', '#9aab85', '#a2a7b3']

const monthRange = () => {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), 1)
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  const toDate = (value) => {
    const year = value.getFullYear()
    const month = String(value.getMonth() + 1).padStart(2, '0')
    const day = String(value.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
  return { start_date: toDate(start), end_date: toDate(end) }
}

const monthLabel = (value) => {
  const [year, month] = value.split('-').map(Number)
  return new Date(year, month - 1, 1).toLocaleDateString('en-IN', { month: 'short' })
}

const insightTone = (type) => ({
  positive: 'positive',
  warning: 'warning',
  alert: 'alert',
  info: 'info',
}[type] || 'info')

function Insights() {
  const { user, logout } = useAuth()
  const [summary, setSummary] = useState(null)
  const [monthly, setMonthly] = useState(null)
  const [categories, setCategories] = useState([])
  const [insights, setInsights] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  const initials = user?.name?.trim().split(/\\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'U'
  const period = useMemo(monthRange, [])

  useEffect(() => {
    let active = true

    async function loadInsights() {
      setIsLoading(true)
      setError('')
      const results = await Promise.allSettled([
        financeApi.summary({ period: 'monthly' }),
        financeApi.monthly({ months: 6 }),
        financeApi.categories(period),
        financeApi.insights(),
      ])

      if (!active) return

      const [summaryResult, monthlyResult, categoryResult, insightsResult] = results
      if (summaryResult.status === 'fulfilled') setSummary(summaryResult.value.data)
      if (monthlyResult.status === 'fulfilled') setMonthly(monthlyResult.value.data)
      if (categoryResult.status === 'fulfilled') {
        const data = categoryResult.value.data
        setCategories(Array.isArray(data?.categories) ? data.categories : [])
      }
      if (insightsResult.status === 'fulfilled') setInsights(insightsResult.value.data)

      const requiredFailed = [summaryResult, monthlyResult, categoryResult].some((result) => result.status === 'rejected')
      if (requiredFailed) setError('Some analytics could not be loaded. Please refresh the page to try again.')
      setIsLoading(false)
    }

    loadInsights()
    return () => { active = false }
  }, [period])

  const cards = [
    { label: 'Income this month', value: summary?.total_income, icon: ArrowDownLeft, tone: 'income' },
    { label: 'Expenses this month', value: summary?.total_expenses, icon: ArrowUpRight, tone: 'expense' },
    { label: 'Net balance', value: summary?.net_balance, icon: Wallet, tone: 'balance' },
  ]

  const trend = (monthly?.history || []).map((item) => ({ ...item, monthLabel: monthLabel(item.month) }))
  const hasTransactions = Number(summary?.transaction_count || 0) > 0 || categories.length > 0

  return (
    <div className="dashboard-layout">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark"><Wallet size={21} /></span><span>KharchaKlick</span></div>
        <div className="sidebar-label">Workspace</div>
        <Link className="sidebar-link" to="/dashboard"><LayoutDashboard size={18} /><span>Overview</span></Link>
        <Link className="sidebar-link" to="/transactions"><ReceiptText size={18} /><span>Transactions</span></Link>
        <Link className="sidebar-link" to="/budgets"><PiggyBank size={18} /><span>Budgets</span></Link>
        <Link className="sidebar-link active" to="/insights"><ChartNoAxesCombined size={18} /><span>Insights</span></Link>
        <Link className="sidebar-link" to="/ai-chat"><Sparkles size={18} /><span>AI Finance Chat</span></Link>
        <div className="sidebar-footer">Your personal finance companion.<br />More clarity, one step at a time.</div>
      </aside>

      <main className="dashboard-main">
        <header className="topbar">
          <div className="topbar-title">Insights</div>
          <div className="user-menu">
            <div className="user-avatar" aria-label={user?.name || 'User'}>{initials}</div>
            <span className="user-name">{user?.name}</span>
            <button className="logout-button" onClick={logout} type="button"><LogOut size={14} /> Sign out</button>
          </div>
        </header>

        <section className="dashboard-content insights-content">
          <div className="dashboard-heading-row">
            <div>
              <span className="eyebrow">Your money, made clearer</span>
              <h1 className="dashboard-heading">Financial insights</h1>
              <p className="dashboard-intro">See where your money goes, how your habits change, and what to do next.</p>
            </div>
            <span className="current-period">{new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</span>
          </div>

          {error && <div className="dashboard-error" role="alert"><AlertTriangle size={18} />{error}</div>}

          <div className="summary-grid insights-summary-grid">
            {cards.map(({ label, value, icon: Icon, tone }) => (
              <article className="summary-card" key={label}>
                <div className={`summary-icon ${tone}`}><Icon size={19} /></div>
                <span className="summary-label">{label}</span>
                <strong className="summary-value">{isLoading ? '—' : currency.format(Number(value || 0))}</strong>
                <span className="summary-note">Month to date</span>
              </article>
            ))}
          </div>

          <div className="insights-chart-grid">
            <section className="panel insights-panel">
              <div className="panel-heading">
                <div><h2>Income vs expenses</h2><p>Your last six months</p></div>
                <BarChart3 size={20} />
              </div>
              {isLoading ? <div className="chart-empty">Loading your monthly activity...</div> : trend.length ? (
                <div className="insights-trend-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trend} margin={{ top: 12, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1ed" />
                      <XAxis dataKey="monthLabel" axisLine={false} tickLine={false} tick={{ fill: '#89968d', fontSize: 12 }} />
                      <YAxis axisLine={false} tickLine={false} tickFormatter={compactCurrency} tick={{ fill: '#89968d', fontSize: 11 }} />
                      <Tooltip formatter={(value) => currency.format(Number(value || 0))} />
                      <Bar dataKey="income" name="Income" fill="#75ad82" radius={[5, 5, 0, 0]} />
                      <Bar dataKey="expenses" name="Expenses" fill="#e4a17f" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <div className="chart-empty">Your monthly trend will appear once transactions are recorded.</div>}
              <div className="chart-legend"><span><i className="legend-income" />Income</span><span><i className="legend-expense" />Expenses</span></div>
            </section>

            <section className="panel insights-panel">
              <div className="panel-heading">
                <div><h2>Where you spend</h2><p>Category breakdown this month</p></div>
                  <ChartNoAxesCombined size={20} />
              </div>
              {isLoading ? <div className="chart-empty">Loading categories...</div> : categories.length ? (
                <>
                  <div className="insights-donut">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={categories} dataKey="amount" nameKey="category" innerRadius="58%" outerRadius="82%" paddingAngle={3}>
                          {categories.map((item, index) => <Cell key={item.category} fill={chartColors[index % chartColors.length]} />)}
                        </Pie>
                        <Tooltip formatter={(value) => currency.format(Number(value || 0))} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="insights-donut-total"><strong>{currency.format(Number(summary?.total_expenses || 0))}</strong><span>Total spent</span></div>
                  </div>
                  <div className="insights-category-list">
                    {categories.slice(0, 6).map((item, index) => (
                      <div className="insights-category-row" key={item.category}>
                        <span className="insights-category-dot" style={{ background: chartColors[index % chartColors.length] }} />
                        <span>{item.category}</span>
                        <strong>{currency.format(Number(item.amount || 0))}</strong>
                        <small>{Number(item.percentage || 0).toFixed(1)}%</small>
                      </div>
                    ))}
                  </div>
                </>
              ) : <div className="chart-empty">Your category breakdown will appear once you add expenses this month.</div>}
            </section>
          </div>

          <section className="panel insights-narrative-panel">
            <div className="panel-heading">
              <div><h2>Personalised takeaways</h2><p>Observations based on your recorded activity</p></div>
              <ShieldCheck size={20} />
            </div>
            {isLoading ? <div className="chart-empty">Reviewing your activity...</div> : !hasTransactions ? (
              <div className="insights-empty">
                <div className="insights-empty-icon"><Lightbulb size={22} /></div>
                <h3>Your insights will appear here</h3>
                <p>Add a few income and expense transactions to unlock category trends, savings observations, and spending comparisons.</p>
                <Link className="primary-button" to="/transactions">Add your first transaction</Link>
              </div>
            ) : (
              <div className="insights-takeaway-list">
                {(insights?.insights || []).map((item, index) => (
                  <article className={`insights-takeaway ${insightTone(item.type)}`} key={`${item.title}-${index}`}>
                    <span className="insights-takeaway-icon">{item.type === 'positive' ? <ShieldCheck size={18} /> : item.type === 'warning' || item.type === 'alert' ? <AlertTriangle size={18} /> : <Lightbulb size={18} />}</span>
                    <div><strong>{item.title}</strong><p>{item.message}</p></div>
                  </article>
                ))}
                {insights?.savings_rate != null && (
                  <div className="insights-savings-rate"><span>Savings rate this month</span><strong>{Number(insights.savings_rate).toFixed(1)}%</strong></div>
                )}
                {!(insights?.insights || []).length && <p className="insights-muted">Keep recording transactions to build a clearer picture of your financial habits.</p>}
              </div>
            )}
          </section>

          {insights?.budget_alerts?.length > 0 && (
            <section className="panel insights-alert-panel">
              <div className="panel-heading"><div><h2>Budget alerts</h2><p>Budgets that may need your attention</p></div><AlertTriangle size={20} /></div>
              {insights.budget_alerts.map((alert, index) => <p className="insights-budget-alert" key={index}><AlertTriangle size={16} />{alert}</p>)}
            </section>
          )}
        </section>
      </main>
    </div>
  )
}

export default Insights

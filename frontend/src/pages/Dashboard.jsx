import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChartNoAxesCombined,
  CircleAlert,
  Clock3,
  Sparkles,
  TrendingUp,
  ShieldCheck,
  Lightbulb,
  LayoutDashboard,
  LogOut,
  PiggyBank,
  ReceiptText,
  Wallet,
  FlaskConical,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useAuth } from '../context/AuthContext'
import { financeApi } from '../services/api'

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

const dateLabel = (value) => new Date(value).toLocaleDateString('en-IN', {
  day: 'numeric',
  month: 'short',
})

function Dashboard() {
  const { user, logout } = useAuth()
  const [summary, setSummary] = useState(null)
  const [monthly, setMonthly] = useState(null)
  const [intelligence, setIntelligence] = useState(null)
  const [spendingExplanation, setSpendingExplanation] = useState(null)
  const [isExplanationLoading, setIsExplanationLoading] = useState(false)
  const [explanationError, setExplanationError] = useState('')
  const [transactions, setTransactions] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  const firstName = user?.name?.trim().split(/\s+/)[0] || 'there'
  const initials = user?.name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'U'

  useEffect(() => {
    let isActive = true

    async function loadDashboard() {
      setIsLoading(true)
      setError('')
      try {
        const [summaryResult, monthlyResult, transactionResult, intelligenceResult] = await Promise.all([
          financeApi.summary({ period: 'monthly' }),
          financeApi.monthly({ months: 6 }),
          financeApi.transactions({ page: 1, page_size: 5 }),
          financeApi.spendingIntelligence(),
        ])

        if (!isActive) return
        setSummary(summaryResult.data)
        setMonthly(monthlyResult.data)
        setIntelligence(intelligenceResult.data)
        const transactionData = transactionResult.data
        setTransactions(Array.isArray(transactionData) ? transactionData : transactionData.items || transactionData.transactions || [])
      } catch {
        if (isActive) setError('We could not load your financial overview. Please refresh the page and try again.')
      } finally {
        if (isActive) setIsLoading(false)
      }
    }

    loadDashboard()
    return () => { isActive = false }
  }, [])

  async function generateSpendingExplanation() {
    setIsExplanationLoading(true)
    setExplanationError('')
    try {
      const response = await financeApi.explainSpending({ period: 'monthly' })
      setSpendingExplanation(response.data)
    } catch {
      setExplanationError('We could not generate your explanation. Please try again.')
    } finally {
      setIsExplanationLoading(false)
    }
  }

  const cards = [
    { label: 'Total income', value: summary?.total_income, icon: ArrowDownLeft, tone: 'income', note: 'This month' },
    { label: 'Total expenses', value: summary?.total_expenses, icon: ArrowUpRight, tone: 'expense', note: 'This month' },
    { label: 'Net balance', value: summary?.net_balance, icon: Wallet, tone: 'balance', note: 'Income minus expenses' },
    { label: 'Transactions', value: summary?.transaction_count ?? 0, icon: ReceiptText, tone: 'count', note: 'This month', isCount: true },
  ]

  return (
    <div className="dashboard-layout">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark"><Wallet size={21} /></span><span>KharchaKlick</span></div>
        <div className="sidebar-label">Workspace</div>
        <Link className="sidebar-link active" to="/dashboard"><LayoutDashboard size={18} /><span>Overview</span></Link>
        <Link className="sidebar-link" to="/transactions"><ReceiptText size={18} /><span>Transactions</span></Link>
        <Link className="sidebar-link" to="/budgets"><PiggyBank size={18} /><span>Budgets</span></Link>
        <Link className="sidebar-link" to="/insights"><ChartNoAxesCombined size={18} /><span>Insights</span></Link>
        <Link className="sidebar-link" to="/savings-coach"><PiggyBank size={18} /><span>Savings Goals</span></Link>
        <Link className="sidebar-link" to="/what-if"><FlaskConical size={18} /><span>What-if Simulator</span></Link>
        <div className="sidebar-footer">Your personal finance companion.<br />More clarity, one step at a time.</div>
      </aside>

      <main className="dashboard-main">
        <header className="topbar">
          <div className="topbar-title">Overview</div>
          <div className="user-menu">
            <div className="user-avatar" aria-label={user?.name || 'User'}>{initials}</div>
            <span className="user-name">{user?.name}</span>
            <button className="logout-button" onClick={logout} type="button"><LogOut size={14} /> Sign out</button>
          </div>
        </header>

        <section className="dashboard-content">
          <div className="dashboard-heading-row">
            <div>
              <span className="eyebrow">Your workspace</span>
              <h1 className="dashboard-heading">Good to see you, {firstName}.</h1>
              <p className="dashboard-intro">Here's how your money is looking this month.</p>
            </div>
            <span className="current-period">{new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</span>
          </div>

          {error && <div className="dashboard-error" role="alert"><CircleAlert size={18} />{error}</div>}

          <div className="summary-grid">
            {cards.map(({ label, value, icon: Icon, tone, note, isCount }) => (
              <article className="summary-card" key={label}>
                <div className={`summary-icon ${tone}`}><Icon size={19} /></div>
                <span className="summary-label">{label}</span>
                <strong className="summary-value">
                  {isLoading ? '—' : isCount ? Number(value || 0).toLocaleString('en-IN') : currency.format(Number(value || 0))}
                </strong>
                <span className="summary-note">{note}</span>
              </article>
            ))}
          </div>

          <section className="panel intelligence-panel" id="spending-intelligence">
            <div className="intelligence-heading">
              <div className="intelligence-heading-icon"><Sparkles size={21} /></div>
              <div className="intelligence-heading-copy">
                <span className="eyebrow">Your money, made clearer</span>
                <h2>Spending intelligence</h2>
                <p>Understand your habits, spot changes and plan the rest of your month.</p>
              </div>
              <span className="intelligence-powered"><ShieldCheck size={14} /> Evidence-based</span>
            </div>
            {isLoading ? <div className="chart-empty">Analysing your spending...</div> : intelligence ? (
              <>
                <div className="intelligence-topline">
                  <span className={`health-status ${intelligence.health_status}`}>{intelligence.health_status === 'building_baseline' ? 'Building your baseline' : intelligence.health_status === 'needs_attention' ? 'Needs attention' : 'On track'}</span>
                  <span className="intelligence-period">Month to date</span>
                </div>
                <div className="intelligence-metrics">
                  <div className="intelligence-metric metric-spent"><span><Wallet size={15} /> Spent so far</span><strong>{currency.format(Number(intelligence.current_month_spending || 0))}</strong><small>Your recorded expenses</small></div>
                  <div className="intelligence-metric metric-expected"><span><TrendingUp size={15} /> Expected by today</span><strong>{intelligence.comparison_spending == null ? 'Not available' : currency.format(Number(intelligence.comparison_spending))}</strong><small>{intelligence.comparison_spending == null ? 'Needs completed-month history' : 'Based on your past spending'}</small></div>
                  <div className="intelligence-metric metric-projected"><span><ChartNoAxesCombined size={15} /> Month-end estimate</span><strong>{intelligence.projected_month_end_spending == null ? 'Not available' : currency.format(Number(intelligence.projected_month_end_spending))}</strong><small>{intelligence.projected_month_end_spending == null ? 'Available after baseline builds' : 'If your current pace continues'}</small></div>
                </div>
                {intelligence.spending_change_percentage != null && (
                  <p className="intelligence-change">Spending is {Math.abs(intelligence.spending_change_percentage)}% {intelligence.spending_change_percentage >= 0 ? 'above' : 'below'} your historical pace ({currency.format(Number(intelligence.spending_change_amount || 0))} difference).</p>
                )}
                {intelligence.monthly_budget != null && (
                  <div className="intelligence-budget">
                    <span><Wallet size={15} /> Monthly budget <strong>{currency.format(Number(intelligence.monthly_budget))}</strong></span>
                    <span>Projected overrun <strong>{intelligence.projected_budget_overrun == null ? 'Not available' : currency.format(Number(intelligence.projected_budget_overrun))}</strong></span>
                  </div>
                )}
                <div className="intelligence-details">
                  <div className="intelligence-detail-card">
                    <h3><TrendingUp size={17} /> What's driving the change?</h3>
                    {intelligence.category_changes?.length ? intelligence.category_changes.map((item) => (
                      <div className="intelligence-driver" key={item.category}><span>{item.category}</span><strong>+{currency.format(Number(item.change_amount))}</strong></div>
                    )) : <p className="intelligence-muted">No category is currently above its expected pace.</p>}
                  </div>
                  <div className="intelligence-detail-card">
                    <h3><CircleAlert size={17} /> Unusual transactions</h3>
                    {intelligence.unusual_transactions?.length ? intelligence.unusual_transactions.map((item) => (
                      <div className="intelligence-driver" key={item.transaction_id}><span>{item.description} · {item.category}</span><strong>{currency.format(Number(item.amount))}</strong></div>
                    )) : <p className="intelligence-muted">No transactions meet the unusual-spend threshold.</p>}
                  </div>
                </div>
                <div className="intelligence-recommendation"><div className="recommendation-icon"><Lightbulb size={19} /></div><div><strong>Suggested next step</strong><p>{intelligence.recommendation}</p></div></div>
                <p className="intelligence-footnote">{intelligence.explanation}</p>
                <div className="ai-explanation-action">
                  <div>
                    <strong>Want a deeper explanation?</strong>
                    <p>Get an AI-written summary of your income, expenses and biggest spending categories.</p>
                  </div>
                  <button type="button" className="explanation-button" onClick={generateSpendingExplanation} disabled={isExplanationLoading}>
                    <Sparkles size={16} /> {isExplanationLoading ? 'Generating...' : spendingExplanation ? 'Refresh explanation' : 'Explain my spending'}
                  </button>
                </div>
                {explanationError && <p className="explanation-error" role="alert">{explanationError}</p>}
                {spendingExplanation && (
                  <section className="ai-explanation-result" aria-live="polite">
                    <div className="ai-explanation-result-heading">
                      <h3><Sparkles size={17} /> Your spending explained</h3>
                      <span>{spendingExplanation.source === 'ai' ? 'AI generated' : 'Smart fallback'}</span>
                    </div>
                    <p className="ai-explanation-summary">{spendingExplanation.summary}</p>
                    <div className="ai-explanation-columns">
                      <div>
                        <h4>Key observations</h4>
                        {spendingExplanation.key_observations?.length ? (
                          <ul>{spendingExplanation.key_observations.map((item, index) => <li key={index}>{item}</li>)}</ul>
                        ) : <p>No additional observations for this period.</p>}
                      </div>
                      <div>
                        <h4>Ideas to consider</h4>
                        {spendingExplanation.actionable_tips?.length ? (
                          <ul>{spendingExplanation.actionable_tips.map((item, index) => <li key={index}>{item}</li>)}</ul>
                        ) : <p>No suggestions are available for this period.</p>}
                      </div>
                    </div>
                    <p className="ai-explanation-footnote">Financial totals are calculated by KharchaKlick from your transactions. {spendingExplanation.source === 'fallback' ? 'AI is currently unavailable, so this explanation uses the built-in fallback.' : 'Generated with ' + (spendingExplanation.model || 'your configured AI model') + '.'}</p>
                  </section>
                )}
              </>
            ) : <div className="chart-empty">Spending intelligence is temporarily unavailable.</div>}
          </section>

          <div className="dashboard-panels">
            <section className="panel spending-panel">
              <div className="panel-heading">
                <div><h2>Income vs expenses</h2><p>Your six-month financial trend</p></div>
                <ChartNoAxesCombined size={20} />
              </div>
              {isLoading ? (
                <div className="chart-empty">Loading your monthly activity...</div>
              ) : monthly?.history?.length ? (
                <div className="trend-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthly.history} margin={{ top: 12, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1ed" />
                      <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#89968d', fontSize: 12 }} />
                      <YAxis axisLine={false} tickLine={false} tickFormatter={compactCurrency} tick={{ fill: '#89968d', fontSize: 11 }} />
                      <Tooltip formatter={(value) => currency.format(Number(value || 0))} />
                      <Bar dataKey="income" name="Income" fill="#75ad82" radius={[5, 5, 0, 0]} />
                      <Bar dataKey="expenses" name="Expenses" fill="#e4a17f" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <div className="chart-empty">Your monthly trend will appear here once you add transactions.</div>}
              <div className="chart-legend"><span><i className="legend-income" />Income</span><span><i className="legend-expense" />Expenses</span></div>
            </section>

            <section className="panel recent-panel">
              <div className="panel-heading">
                <div><h2>Recent transactions</h2><p>Your latest money activity</p></div>
                <Clock3 size={20} />
              </div>
              {isLoading ? <div className="transaction-empty">Loading transactions...</div> : transactions.length ? (
                <div className="transaction-list">
                  {transactions.map((transaction) => {
                    const isIncome = transaction.transaction_type === 'income'
                    return (
                      <article className="transaction-row" key={transaction.id}>
                        <div className={`transaction-type-icon ${isIncome ? 'income' : 'expense'}`}>
                          {isIncome ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}
                        </div>
                        <div className="transaction-description">
                          <strong>{transaction.description}</strong>
                          <span>{transaction.category} · {dateLabel(transaction.transaction_date)}</span>
                        </div>
                        <strong className={`transaction-amount ${isIncome ? 'positive' : 'negative'}`}>
                          {isIncome ? '+' : '−'}{currency.format(Number(transaction.amount || 0))}
                        </strong>
                      </article>
                    )
                  })}
                </div>
              ) : <div className="transaction-empty">No transactions yet. Your activity will show up here.</div>}
            </section>
          </div>
        </section>
      </main>
    </div>
  )
}

export default Dashboard

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle, ArrowUpRight, ChartNoAxesCombined, FlaskConical,
  LayoutDashboard, Lightbulb, LogOut, PiggyBank, ReceiptText, Sparkles, Wallet,
} from 'lucide-react'
import {
  Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer,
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
const palette = ['#4f8b62', '#9abf83', '#d5a16e', '#7d9bc2', '#a58abd', '#d47d70', '#82aaa4', '#c3b879', '#9babb5']
const compactCurrency = (value) => {
  const amount = Number(value || 0)
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1)}L`
  if (amount >= 1000) return `₹${(amount / 1000).toFixed(1)}k`
  return `₹${amount.toFixed(0)}`
}
const monthLabel = (value) => {
  const [year, month] = value.split('-').map(Number)
  return new Date(year, month - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
}
const currentMonthRange = () => {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), 1)
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  const toIso = (date) => {
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    return local.toISOString().slice(0, 10)
  }
  return { start_date: toIso(start), end_date: toIso(end) }
}

function Insights() {
  const { user, logout } = useAuth()
  const [months, setMonths] = useState('12')
  const [trend, setTrend] = useState(null)
  const [categories, setCategories] = useState(null)
  const [insights, setInsights] = useState(null)
  const [forecast, setForecast] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const initials = user?.name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'U'

  useEffect(() => {
    let active = true
    async function loadInsights() {
      setLoading(true)
      setError('')
      try {
        const [trendResult, categoryResult, insightResult, forecastResult] = await Promise.all([
          financeApi.monthly({ months: Number(months) }),
          financeApi.categories(currentMonthRange()),
          financeApi.insights(),
          financeApi.spendingIntelligence(),
        ])
        if (!active) return
        setTrend(trendResult.data)
        setCategories(categoryResult.data)
        setInsights(insightResult.data)
        setForecast(forecastResult.data)
      } catch (requestError) {
        if (active) setError(requestError?.response?.data?.detail || 'We could not load your insights. Please refresh and try again.')
      } finally {
        if (active) setLoading(false)
      }
    }
    loadInsights()
    return () => { active = false }
  }, [months])

  const chartData = useMemo(() => (trend?.history || []).map((item) => ({
    ...item,
    label: monthLabel(item.month),
    income: Number(item.income || 0),
    expenses: Number(item.expenses || 0),
    net: Number(item.net || 0),
  })), [trend])

  const categoryData = (categories?.categories || []).map((item) => ({ ...item, amount: Number(item.amount || 0) }))
  const expenseChange = Number(trend?.expense_change_amount || 0)
  const expenseChangePct = trend?.expense_change_percentage
  const savingRate = insights?.savings_rate
  const positiveSavings = Number(savingRate || 0) >= 0
  const hasHistory = Boolean(insights?.has_sufficient_data)

  return (
    <div className="dashboard-layout">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark"><Wallet size={21} /></span><span>KharchaKlick</span></div>
        <div className="sidebar-label">Workspace</div>
        <Link className="sidebar-link" to="/dashboard"><LayoutDashboard size={18} /><span>Overview</span></Link>
        <Link className="sidebar-link" to="/transactions"><ReceiptText size={18} /><span>Transactions</span></Link>
        <Link className="sidebar-link" to="/budgets"><PiggyBank size={18} /><span>Budgets</span></Link>
        <Link className="sidebar-link active" to="/insights"><ChartNoAxesCombined size={18} /><span>Insights</span></Link>
        <Link className="sidebar-link" to="/savings-coach"><Sparkles size={18} /><span>Savings Coach</span></Link>
        <Link className="sidebar-link" to="/what-if"><FlaskConical size={18} /><span>What-if Simulator</span></Link>
        <div className="sidebar-footer">Patterns over time.<br />Decisions with context.</div>
      </aside>

      <main className="dashboard-main insights-main">
        <header className="topbar">
          <div className="topbar-title">Insights & analysis</div>
          <div className="user-menu">
            <div className="user-avatar" aria-label={user?.name || 'User'}>{initials}</div>
            <span className="user-name">{user?.name}</span>
            <button className="logout-button" onClick={logout} type="button"><LogOut size={14} /> Sign out</button>
          </div>
        </header>

        <section className="dashboard-content insights-content">
          <div className="insights-hero">
            <div>
              <span className="eyebrow">Beyond the numbers</span>
              <h1>Know your money patterns.</h1>
              <p>Explore where your money goes, how your habits shift, and what deserves your attention.</p>
            </div>
            <label className="insights-range">
              <span>Trend window</span>
              <select value={months} onChange={(event) => setMonths(event.target.value)}>
                <option value="6">Last 6 months</option>
                <option value="12">Last 12 months</option>
                <option value="24">Last 24 months</option>
              </select>
            </label>
          </div>

          {error && <div className="dashboard-error" role="alert"><AlertTriangle size={18} />{error}</div>}

          {loading ? <div className="insights-loading">Reading your financial patterns...</div> : (
            <>
              <section className="insight-pulse">
                <div className="pulse-copy">
                  <span className="pulse-kicker"><Sparkles size={15} /> THIS MONTH'S SIGNAL</span>
                  <h2>{insights?.top_spending_category ? `${insights.top_spending_category} is your biggest spending category` : 'Your spending story is taking shape'}</h2>
                  <p>{hasHistory
                    ? 'Your records are ready for a more meaningful comparison against your own financial history.'
                    : 'Keep adding transactions. As your history grows, KharchaKlick can identify reliable patterns instead of guessing.'}</p>
                </div>
                <div className="pulse-stat">
                  <span>Recorded savings rate</span>
                  <strong className={positiveSavings ? 'positive' : 'negative'}>{savingRate == null ? '—' : `${Number(savingRate).toFixed(1)}%`}</strong>
                  <small>{savingRate == null ? 'Income history needed' : 'Income minus expenses, as a share of income'}</small>
                </div>
              </section>

              <div className="insights-grid">
                <section className="panel insight-chart-panel">
                  <div className="insight-panel-heading">
                    <div><span className="eyebrow">Your trajectory</span><h2>Income & spending over time</h2><p>See how the balance between earning and spending changes.</p></div>
                    <ChartNoAxesCombined size={20} />
                  </div>
                  {chartData.length ? (
                    <div className="insight-area-chart">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={chartData} margin={{ top: 12, right: 8, left: -15, bottom: 0 }}>
                          <defs>
                            <linearGradient id="insightIncomeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#77ad83" stopOpacity={0.28} /><stop offset="100%" stopColor="#77ad83" stopOpacity={0.02} /></linearGradient>
                            <linearGradient id="insightExpenseFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#d99a76" stopOpacity={0.22} /><stop offset="100%" stopColor="#d99a76" stopOpacity={0.02} /></linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1ed" />
                          <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#89968d', fontSize: 11 }} />
                          <YAxis axisLine={false} tickLine={false} tickFormatter={compactCurrency} tick={{ fill: '#89968d', fontSize: 10 }} />
                          <Tooltip formatter={(value) => currency.format(Number(value || 0))} />
                          <Area type="monotone" dataKey="income" name="Income" stroke="#659b72" strokeWidth={2.5} fill="url(#insightIncomeFill)" />
                          <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#d28b66" strokeWidth={2.5} fill="url(#insightExpenseFill)" />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  ) : <div className="insights-empty">Add transactions to start building your financial timeline.</div>}
                  <div className="insight-legend"><span><i className="income-dot" />Income</span><span><i className="expense-dot" />Expenses</span></div>
                </section>

                <section className="panel category-panel">
                  <div className="insight-panel-heading">
                    <div><span className="eyebrow">Where it goes</span><h2>Spending composition</h2><p>Expense categories for the current month.</p></div>
                    <PiggyBank size={20} />
                  </div>
                  {categoryData.length ? (
                    <>
                      <div className="category-chart-wrap">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie data={categoryData} dataKey="amount" nameKey="category" innerRadius={58} outerRadius={88} paddingAngle={3}>
                              {categoryData.map((entry, index) => <Cell key={entry.category} fill={palette[index % palette.length]} />)}
                            </Pie>
                            <Tooltip formatter={(value) => currency.format(Number(value || 0))} />
                          </PieChart>
                        </ResponsiveContainer>
                        <div className="category-chart-total"><strong>{currency.format(Number(categories?.total_expenses || 0))}</strong><span>total expenses</span></div>
                      </div>
                      <div className="category-legend">
                        {categoryData.slice(0, 6).map((item, index) => (
                          <div key={item.category}><span><i style={{ background: palette[index % palette.length] }} />{item.category}</span><strong>{Number(item.percentage).toFixed(0)}%</strong></div>
                        ))}
                      </div>
                    </>
                  ) : <div className="insights-empty">No expense categories recorded this month yet.</div>}
                </section>
              </div>

              <section className="panel month-compare-panel">
                <div className="insight-panel-heading">
                  <div><span className="eyebrow">Month-on-month</span><h2>What changed since last month?</h2><p>Compare the current month with the previous calendar month.</p></div>
                  <ArrowUpRight size={20} />
                </div>
                <div className="comparison-grid">
                  <article><span>Expense movement</span><strong className={expenseChange <= 0 ? 'positive' : 'negative'}>{expenseChange > 0 ? '+' : expenseChange < 0 ? '−' : ''}{currency.format(Math.abs(expenseChange))}</strong><small>{expenseChangePct == null ? 'No previous-month baseline' : `${Math.abs(expenseChangePct).toFixed(1)}% ${expenseChangePct > 0 ? 'higher' : expenseChangePct < 0 ? 'lower' : 'unchanged'} than last month`}</small></article>
                  <article><span>Current month net</span><strong className={Number(trend?.current_month_net || 0) >= 0 ? 'positive' : 'negative'}>{currency.format(Number(trend?.current_month_net || 0))}</strong><small>Income after recorded expenses</small></article>
                  <article><span>Previous month net</span><strong>{currency.format(Number(trend?.previous_month_net || 0))}</strong><small>Last calendar month</small></article>
                </div>
              </section>

              <section className="panel forecast-panel">
                <div className="insight-panel-heading">
                  <div><span className="eyebrow">Looking ahead</span><h2>Smart expense forecast</h2><p>Estimates based on your three most recent completed months.</p></div>
                  <Sparkles size={20} />
                </div>
                {forecast?.projected_next_month_spending != null ? (
                  <>
                    <div className="forecast-summary">
                      <div><span>Projected spending · {monthLabel(forecast.forecast_month)}</span><strong>{currency.format(Number(forecast.projected_next_month_spending))}</strong></div>
                      <div><span>Month-end estimate</span><strong>{forecast.projected_month_end_spending == null ? '—' : currency.format(Number(forecast.projected_month_end_spending))}</strong></div>
                      <div><span>Forecast confidence</span><strong className={`confidence-${forecast.forecast_confidence}`}>{forecast.forecast_confidence}</strong><small>{forecast.forecast_months_with_data} of 3 historical months contain spending</small></div>
                    </div>
                    <div className="forecast-category-list">
                      <div className="forecast-list-heading"><strong>Next-month category outlook</strong><span>Monthly average</span></div>
                      {forecast.category_forecasts?.length ? forecast.category_forecasts.map((item) => (
                        <div className="forecast-category-row" key={item.category}>
                          <span>{item.category}</span><strong>{currency.format(Number(item.projected_spending || 0))}</strong>
                        </div>
                      )) : <div className="insights-empty compact">Category forecasts will appear as spending history grows.</div>}
                    </div>
                  </>
                ) : (
                  <div className="insights-empty compact">Add completed-month expense history to unlock a personal forecast. Estimates appear after your first month with recorded spending and become more reliable as history grows.</div>
                )}
                {forecast?.projected_budget_overrun != null && Number(forecast.projected_budget_overrun) > 0 && (
                  <div className="forecast-budget-warning"><AlertTriangle size={16} />Your current-month spending is projected to exceed its budget by {currency.format(Number(forecast.projected_budget_overrun))}.</div>
                )}
                {forecast?.explanation && <p className="forecast-footnote">{forecast.explanation}</p>}
              </section>

              <div className="insights-lower-grid">
                <section className="panel">
                  <div className="insight-panel-heading"><div><span className="eyebrow">Personal signals</span><h2>Insights from your activity</h2></div><Lightbulb size={20} /></div>
                  {insights?.insights?.length ? <div className="financial-insight-list">
                    {insights.insights.map((item, index) => (
                      <article className={`financial-insight ${item.type}`} key={`${item.title}-${index}`}>
                        <span className="financial-insight-mark"><Sparkles size={15} /></span>
                        <div><strong>{item.title}</strong><p>{item.message}</p></div>
                      </article>
                    ))}
                  </div> : <div className="insights-empty compact">No additional signals yet. Keep recording activity to unlock more insights.</div>}
                </section>

                <section className="panel budget-signal-panel">
                  <div className="insight-panel-heading"><div><span className="eyebrow">Budget watch</span><h2>Limits that need attention</h2><p>Alerts based on the budgets you've configured.</p></div><Wallet size={20} /></div>
                  {insights?.budget_alerts?.length ? <ul className="budget-alert-list">{insights.budget_alerts.map((alert, index) => <li key={index}><AlertTriangle size={15} />{alert}</li>)}</ul>
                    : <div className="insights-empty compact">{insights?.has_sufficient_data ? 'No budget alerts right now.' : 'Budget signals will appear as you add budgets and transactions.'}</div>}
                  <Link className="insights-budget-link" to="/budgets"><PiggyBank size={15} /> Manage budgets</Link>
                </section>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  )
}

export default Insights

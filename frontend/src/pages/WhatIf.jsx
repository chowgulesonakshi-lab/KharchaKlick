import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChartNoAxesCombined, FlaskConical, LayoutDashboard, LogOut, PiggyBank, ReceiptText, Sparkles, Wallet } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { financeApi } from '../services/api'
import './WhatIf.css'

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const initialsFor = (name) => name?.trim().split(/\\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'U'

function WhatIf() {
  const { user, logout } = useAuth()
  const [baseline, setBaseline] = useState(null)
  const [budgets, setBudgets] = useState([])
  const [incomeChange, setIncomeChange] = useState('0')
  const [expenseChange, setExpenseChange] = useState('0')
  const [oneTimeCost, setOneTimeCost] = useState('0')
  const [months, setMonths] = useState('6')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true); setError('')
      try {
        const now = new Date()
        const [monthlyResult, budgetResult] = await Promise.all([financeApi.monthly({ months: 1 }), financeApi.budgets({ month: now.getMonth() + 1, year: now.getFullYear() })])
        if (!active) return
        setBaseline({ income: Number(monthlyResult.data.current_month_income || 0), expenses: Number(monthlyResult.data.current_month_expenses || 0) })
        setBudgets(Array.isArray(budgetResult.data) ? budgetResult.data : [])
      } catch (requestError) { if (active) setError(requestError?.response?.data?.detail || 'Could not load your current financial baseline.') }
      finally { if (active) setLoading(false) }
    }
    load()
    return () => { active = false }
  }, [])
  const scenario = useMemo(() => {
    if (!baseline) return null
    const income = Math.max(0, baseline.income + Number(incomeChange || 0))
    const expenses = Math.max(0, baseline.expenses + Number(expenseChange || 0))
    const net = income - expenses
    const period = Number(months)
    const total = net * period - Number(oneTimeCost || 0)
    const overall = budgets.find((item) => item.category == null)
    const budgetLimit = overall ? Number(overall.amount || 0) : budgets.reduce((sum, item) => sum + Number(item.amount || 0), 0)
    return { income, expenses, net, total, period, budgetLimit, budgetRemaining: budgetLimit - expenses, hasOverall: Boolean(overall) }
  }, [baseline, incomeChange, expenseChange, oneTimeCost, months, budgets])
  const reset = () => { setIncomeChange('0'); setExpenseChange('0'); setOneTimeCost('0'); setMonths('6') }
  const initials = initialsFor(user?.name)
  return (
    <div className="dashboard-layout">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark"><Wallet size={21} /></span><span>KharchaKlick</span></div>
        <div className="sidebar-label">Workspace</div>
        <Link className="sidebar-link" to="/dashboard"><LayoutDashboard size={18} /><span>Overview</span></Link>
        <Link className="sidebar-link" to="/transactions"><ReceiptText size={18} /><span>Transactions</span></Link>
        <Link className="sidebar-link" to="/budgets"><PiggyBank size={18} /><span>Budgets</span></Link>
        <Link className="sidebar-link" to="/insights"><ChartNoAxesCombined size={18} /><span>Insights</span></Link>
        <Link className="sidebar-link" to="/savings-coach"><Sparkles size={18} /><span>Savings Coach</span></Link>
        <Link className="sidebar-link active" to="/what-if"><FlaskConical size={18} /><span>What-if Simulator</span></Link>
        <div className="sidebar-footer">Explore possibilities.<br />Plan with your numbers.</div>
      </aside>
      <main className="dashboard-main">
        <header className="topbar"><div className="topbar-title">What-if simulator</div><div className="user-menu"><div className="user-avatar" aria-label={user?.name || 'User'}>{initials}</div><span className="user-name">{user?.name}</span><button className="logout-button" onClick={logout} type="button"><LogOut size={14} /> Sign out</button></div></header>
        <section className="dashboard-content whatif-content">
          <div className="whatif-hero"><div><span className="eyebrow">Plan before you commit</span><h1 className="dashboard-heading">What if your finances changed?</h1><p className="dashboard-intro">Adjust income and spending to see how a different month could affect your cash flow and savings.</p></div><button className="filter-reset whatif-reset" type="button" onClick={reset}>Reset scenario</button></div>
          {error && <div className="dashboard-error" role="alert">{error}</div>}
          {loading ? <div className="panel transaction-empty">Loading your financial baseline...</div> : baseline && scenario && (
            <>
              <div className="whatif-grid">
                <section className="panel whatif-controls"><div className="insight-panel-heading"><div><span className="eyebrow">Build a scenario</span><h2>Change your monthly numbers</h2><p>These changes are simulations only. Your transactions and budgets won't be modified.</p></div><FlaskConical size={20} /></div>
                  <label className="whatif-field"><span>Monthly income change (₹)</span><input type="number" step="100" value={incomeChange} onChange={(event) => setIncomeChange(event.target.value)} /><small>Use a positive value for a raise or extra income.</small></label>
                  <label className="whatif-field"><span>Monthly expense change (₹)</span><input type="number" step="100" value={expenseChange} onChange={(event) => setExpenseChange(event.target.value)} /><small>Use a negative value to simulate spending cuts.</small></label>
                  <label className="whatif-field"><span>One-time expense (₹)</span><input type="number" min="0" step="100" value={oneTimeCost} onChange={(event) => setOneTimeCost(event.target.value)} /><small>For a purchase, trip, or unexpected cost during this period.</small></label>
                  <label className="whatif-field"><span>Projection period</span><select value={months} onChange={(event) => setMonths(event.target.value)}><option value="3">3 months</option><option value="6">6 months</option><option value="12">12 months</option></select></label>
                </section>
                <section className="panel whatif-results"><div className="insight-panel-heading"><div><span className="eyebrow">Scenario outcome</span><h2>Your projected position</h2><p>Based on your recorded current-month income and expenses.</p></div><ChartNoAxesCombined size={20} /></div>
                  <div className="whatif-metrics">
                    <article><span>Simulated monthly income</span><strong>{currency.format(scenario.income)}</strong></article>
                    <article><span>Simulated monthly expenses</span><strong>{currency.format(scenario.expenses)}</strong></article>
                    <article><span>Monthly surplus / deficit</span><strong className={scenario.net >= 0 ? 'positive' : 'negative'}>{currency.format(scenario.net)}</strong></article>
                    <article className="whatif-total"><span>Estimated net over {scenario.period} months</span><strong className={scenario.total >= 0 ? 'positive' : 'negative'}>{currency.format(scenario.total)}</strong><small>After one-time expense of {currency.format(Number(oneTimeCost || 0))}</small></article>
                  </div>
                  <div className="whatif-comparison"><div><span>Current monthly net</span><strong>{currency.format(baseline.income - baseline.expenses)}</strong></div><div><span>Scenario monthly net</span><strong>{currency.format(scenario.net)}</strong></div><div><span>Change per month</span><strong className={scenario.net - (baseline.income - baseline.expenses) >= 0 ? 'positive' : 'negative'}>{currency.format(scenario.net - (baseline.income - baseline.expenses))}</strong></div></div>
                  {scenario.budgetLimit > 0 && <div className={scenario.budgetRemaining < 0 ? 'whatif-budget warning' : 'whatif-budget'}><span>{scenario.hasOverall ? 'Overall monthly budget impact' : 'Combined category budget impact'}</span><strong>{scenario.budgetRemaining < 0 ? currency.format(Math.abs(scenario.budgetRemaining)) + ' over budget' : currency.format(scenario.budgetRemaining) + ' remaining'}</strong><small>Simulated expenses: {currency.format(scenario.expenses)} · Budget limit: {currency.format(scenario.budgetLimit)}</small></div>}
                </section>
              </div>
              <p className="whatif-disclaimer">Illustrative projection using your current month's recorded totals as the baseline. It assumes the same monthly income and expense pattern continues; it is not a guarantee or financial advice.</p>
            </>
          )}
        </section>
      </main>
    </div>
  )
}
export default WhatIf
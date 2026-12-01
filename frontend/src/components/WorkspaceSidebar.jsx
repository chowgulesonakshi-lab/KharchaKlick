import { NavLink } from 'react-router-dom'
import {
  ChartNoAxesCombined,
  LayoutDashboard,
  PiggyBank,
  ReceiptText,
  Sparkles,
  Wallet,
} from 'lucide-react'

const links = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/transactions', label: 'Transactions', icon: ReceiptText },
  { to: '/budgets', label: 'Budgets', icon: PiggyBank },
  { to: '/insights', label: 'Insights', icon: ChartNoAxesCombined },
  { to: '/ai-chat', label: 'AI Finance Chat', icon: Sparkles },
]

export function WorkspaceNav() {
  return (
    <nav className="sidebar-nav" aria-label="Main navigation">
      {links.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/dashboard'}
          className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
        >
          <Icon size={18} />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  )
}

export default function WorkspaceSidebar() {
  return (
    <aside className="sidebar">
      <NavLink to="/dashboard" className="brand">
        <span className="brand-mark"><Wallet size={21} /></span>
        <span>KharchaKlick</span>
      </NavLink>
      <div className="sidebar-label">Workspace</div>
      <WorkspaceNav />
      <div className="sidebar-footer">Your personal finance companion.<br />More clarity, one step at a time.</div>
    </aside>
  )
}

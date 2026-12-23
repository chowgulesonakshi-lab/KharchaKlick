import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, Check, FileImage, LayoutDashboard, LogOut, PiggyBank,
  ReceiptText, RotateCcw, ScanLine, ShieldCheck, Sparkles, Upload, Wallet, X,
  FlaskConical,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { financeApi } from '../services/api'
import './ReceiptScanner.css'

const categories = ['Food', 'Transport', 'Shopping', 'Bills', 'Education', 'Entertainment', 'Health', 'Travel', 'Other']
const paymentMethods = ['Cash', 'UPI', 'Cheque', 'Credit Card', 'Debit Card', 'Card', 'Net Banking', 'Wallet', 'Other']
const messageFrom = (error, fallback) => {
  const detail = error.response?.data?.detail
  return typeof detail === 'string' ? detail : fallback
}

function ReceiptScanner() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const inputRef = useRef(null)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [scan, setScan] = useState(null)
  const [form, setForm] = useState(null)
  const [isScanning, setIsScanning] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!file) {
      setPreview('')
      return undefined
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const initials = user?.name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'U'

  function chooseFile(nextFile) {
    setError('')
    setNotice('')
    setScan(null)
    setForm(null)
    setFile(null)
    if (!nextFile) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(nextFile.type)) {
      setError('Choose a JPG, PNG or WEBP image.')
      return
    }
    if (nextFile.size > 5 * 1024 * 1024) {
      setError('Receipt images must be 5 MB or smaller.')
      return
    }
    setFile(nextFile)
  }

  async function scanReceipt() {
    if (!file) return
    setIsScanning(true)
    setError('')
    setNotice('')
    try {
      const data = new FormData()
      data.append('file', file)
      const response = await financeApi.scanReceipt(data)
      const result = response.data
      setScan(result)
      if (result.already_confirmed) {
        setNotice(result.message || 'This receipt was already used.')
        return
      }
      const extracted = result.extracted || {}
      setForm({
        merchant: extracted.merchant || '',
        description: extracted.description || (extracted.merchant ? `Purchase at ${extracted.merchant}` : 'Receipt expense'),
        payer: extracted.payer || '',
        transaction_number: extracted.transaction_number || '',
        transaction_date: extracted.receipt_date || '',
        amount: extracted.total_amount || '',
        subtotal: extracted.subtotal || '',
        tax_amount: extracted.tax_amount || '',
        category: categories.includes(extracted.suggested_category) ? extracted.suggested_category : 'Other',
        payment_method: paymentMethods.includes(extracted.payment_method) ? extracted.payment_method : 'Other',
      })
      setNotice(result.message || 'Review the extracted details before saving.')
    } catch (requestError) {
      setError(messageFrom(requestError, 'We could not read this receipt. Try a clearer image.'))
    } finally {
      setIsScanning(false)
    }
  }

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function confirmExpense(event) {
    event.preventDefault()
    if (!scan?.scan_id || !form) return
    const amount = Number(form.amount)
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Check the total amount before saving.')
      return
    }
    setIsSaving(true)
    setError('')
    try {
      await financeApi.confirmReceipt({
        scan_id: scan.scan_id,
        transaction: {
          amount: amount.toFixed(2),
          description: form.description.trim() || (form.merchant.trim() ? `Purchase at ${form.merchant.trim()}` : 'Receipt expense'),
          merchant: form.merchant.trim() || null,
          category: form.category,
          payment_method: form.payment_method,
          transaction_type: 'expense',
          transaction_date: `${form.transaction_date}T12:00:00`,
        },
      })
      navigate('/transactions', { replace: true })
    } catch (requestError) {
      setError(messageFrom(requestError, 'The expense could not be saved. Review the details and try again.'))
    } finally {
      setIsSaving(false)
    }
  }

  function resetScan() {
    setFile(null)
    setScan(null)
    setForm(null)
    setError('')
    setNotice('')
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <div className="dashboard-layout">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark"><Wallet size={21} /></span><span>KharchaKlick</span></div>
        <div className="sidebar-label">Workspace</div>
        <Link className="sidebar-link" to="/dashboard"><LayoutDashboard size={18} /><span>Overview</span></Link>
        <Link className="sidebar-link" to="/transactions"><ReceiptText size={18} /><span>Transactions</span></Link>
        <Link className="sidebar-link" to="/budgets"><PiggyBank size={18} /><span>Budgets</span></Link>
        <Link className="sidebar-link" to="/insights"><Sparkles size={18} /><span>Insights</span></Link>
        <Link className="sidebar-link" to="/what-if"><FlaskConical size={18} /><span>What-if Simulator</span></Link>
        <div className="sidebar-footer">Your personal finance companion.<br />More clarity, one step at a time.</div>
      </aside>

      <main className="dashboard-main">
        <header className="topbar">
          <div className="topbar-title">Receipt scanner</div>
          <div className="user-menu">
            <div className="user-avatar" aria-label={user?.name || 'User'}>{initials}</div>
            <span className="user-name">{user?.name}</span>
            <button className="logout-button" onClick={logout} type="button"><LogOut size={14} /> Sign out</button>
          </div>
        </header>

        <section className="dashboard-content receipt-page">
          <Link className="receipt-back-link" to="/transactions"><ArrowLeft size={16} /> Back to transactions</Link>
          <div className="dashboard-heading-row">
            <div>
              <span className="eyebrow">Less typing, easier tracking</span>
              <h1 className="dashboard-heading">Scan a receipt</h1>
              <p className="dashboard-intro">Upload a receipt and review the details before adding an expense.</p>
            </div>
            <span className="receipt-privacy"><ShieldCheck size={15} /> Images are not stored</span>
          </div>

          <section className="panel receipt-upload-panel">
            <div className="receipt-panel-heading">
              <div className="receipt-heading-icon"><ScanLine size={20} /></div>
              <div><h2>Upload your receipt</h2><p>JPG, PNG or WEBP · Up to 5 MB</p></div>
            </div>
            <button
              type="button"
              className="receipt-dropzone"
              onClick={() => inputRef.current?.click()}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => { event.preventDefault(); chooseFile(event.dataTransfer.files?.[0]) }}
              aria-label="Choose or drop a receipt image"
            >
              {preview ? <img src={preview} alt="Receipt preview" className="receipt-preview" /> : (
                <span className="receipt-upload-empty">
                  <span className="receipt-upload-icon"><Upload size={23} /></span>
                  <strong>Choose a receipt image</strong>
                  <span>or drag and drop it here</span>
                  <small>Make sure the text and total are clearly visible</small>
                </span>
              )}
            </button>
            <input ref={inputRef} className="receipt-file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => chooseFile(event.target.files?.[0])} />
            <div className="receipt-upload-actions">
              <span className="receipt-file-name">{file ? <><FileImage size={15} /> {file.name}</> : 'No image selected'}</span>
              <div>
                {file && <button className="receipt-secondary-button" type="button" onClick={resetScan} disabled={isScanning || isSaving}><X size={15} /> Clear</button>}
                <button className="primary-button receipt-scan-button" type="button" onClick={scanReceipt} disabled={!file || isScanning || isSaving}>
                  <ScanLine size={16} /> {isScanning ? 'Reading receipt...' : scan ? 'Scan again' : 'Scan receipt'}
                </button>
              </div>
            </div>
          </section>

          {error && <div className="dashboard-error" role="alert">{error}</div>}
          {notice && <div className="receipt-notice" role="status">{notice}</div>}
          {scan?.extracted?.ocr_debug_text && (
            <details className="receipt-ocr-debug">
              <summary>Recognized OCR text (development diagnostic)</summary>
              <pre>{scan.extracted.ocr_debug_text}</pre>
            </details>
          )}

          {form && scan?.scan_id && (
            <section className="panel receipt-review-panel">
              <div className="receipt-panel-heading">
                <div className="receipt-heading-icon"><Check size={20} /></div>
                <div><h2>Review extracted details</h2><p>OCR can make mistakes. Check every field before saving.</p></div>
                <span className="receipt-suggestion-tag"><Sparkles size={13} /> Suggested category</span>
              </div>
              <form className="receipt-review-form" onSubmit={confirmExpense}>
                <div className="receipt-review-grid">
                  <div className="field"><label htmlFor="receipt-merchant">Merchant</label><input id="receipt-merchant" maxLength="120" value={form.merchant} onChange={(event) => updateField('merchant', event.target.value)} placeholder="Merchant name" /></div>
                  <div className="field"><label htmlFor="receipt-description">Description / purpose</label><input id="receipt-description" maxLength="180" value={form.description} onChange={(event) => updateField('description', event.target.value)} placeholder="What was this payment for?" /></div>
                  <div className="field"><label htmlFor="receipt-date">Receipt date</label><input id="receipt-date" type="date" required value={form.transaction_date} onChange={(event) => updateField('transaction_date', event.target.value)} /></div>
                  <div className="field"><label htmlFor="receipt-total">Total amount (₹)</label><input id="receipt-total" type="number" min="0.01" step="0.01" required value={form.amount} onChange={(event) => updateField('amount', event.target.value)} placeholder="Enter the final payable amount" /></div>
                  <div className="field"><label htmlFor="receipt-payer">Payer / customer (extracted)</label><input id="receipt-payer" value={form.payer} readOnly placeholder="Not detected" /></div>
                  <div className="field"><label htmlFor="receipt-reference">Transaction reference (extracted)</label><input id="receipt-reference" value={form.transaction_number} readOnly placeholder="Not detected" /></div>
                  <div className="field"><label htmlFor="receipt-category">Expense category</label><select id="receipt-category" value={form.category} onChange={(event) => updateField('category', event.target.value)}>{categories.map((item) => <option key={item}>{item}</option>)}</select></div>
                  <div className="field"><label htmlFor="receipt-payment">Payment method</label><select id="receipt-payment" value={form.payment_method} onChange={(event) => updateField('payment_method', event.target.value)}>{paymentMethods.map((item) => <option key={item}>{item}</option>)}</select></div>
                  <div className="field"><label htmlFor="receipt-subtotal">Subtotal (extracted)</label><input id="receipt-subtotal" value={form.subtotal} readOnly placeholder="Not detected" /></div>
                  <div className="field"><label htmlFor="receipt-tax">Tax / GST (extracted)</label><input id="receipt-tax" value={form.tax_amount} readOnly placeholder="Not detected" /></div>
                </div>
                <div className="receipt-confirm-note"><ShieldCheck size={16} /> Nothing is added to your transactions until you confirm below.</div>
                <div className="transaction-form-actions">
                  <button className="receipt-secondary-button" type="button" onClick={resetScan} disabled={isSaving}><RotateCcw size={15} /> Start over</button>
                  <button className="primary-button" type="submit" disabled={isSaving || !form.amount}>{isSaving ? 'Saving expense...' : 'Confirm and save expense'}</button>
                </div>
              </form>
            </section>
          )}
        </section>
      </main>
    </div>
  )
}

export default ReceiptScanner

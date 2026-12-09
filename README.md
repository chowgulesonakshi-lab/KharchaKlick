# KharchaKlick

### Personal Finance & AI-Powered Spending Companion

KharchaKlick is a full-stack personal finance application that helps users track income and expenses, manage budgets, and understand their financial habits. It combines user-scoped financial data, analytics, explainable spending insights, and an optional Ollama-powered AI layer.

**Built with:** React · FastAPI · PostgreSQL · SQLAlchemy · JWT · Ollama

---

## Overview

Tracking transactions is only the starting point. KharchaKlick brings day-to-day money management and financial analysis into one workspace:

- Record and manage income and expense transactions.
- Monitor monthly and category-wise budgets.
- Review financial summaries, spending composition, and trends.
- Explore personal insights based on recorded activity.
- Ask questions about financial activity with the Mitra assistant.
- Get AI-generated spending explanations grounded in backend-calculated figures.

Financial records and analytics are scoped to the authenticated user. AI features are optional and have deterministic fallbacks when the configured model is unavailable.

## Features

| Area | Capabilities |
|---|---|
| **Authentication** | User registration and login, bcrypt password hashing, and JWT-protected API requests. |
| **Transactions** | Create, update, delete, search, filter, sort, and paginate income and expense records. |
| **Receipt OCR** | Upload JPG, PNG, or WEBP receipts, extract merchant/date/totals/tax/payment details locally, suggest an expense category, and review before saving. Duplicate receipt images are detected per user; uploaded image bytes are not retained. |
| **Dashboard** | Review income, expenses, net balance, category-wise spending, monthly summaries, and spending signals. |
| **Budgets** | Create monthly or category budgets and monitor spending, remaining amounts, utilization, and alerts. |
| **Insights** | Explore income and expense trends, spending composition, month-on-month changes, savings rate, personal signals, and budget alerts. |
| **Spending intelligence** | Identify budget overruns, category concentration, unusual transactions, and current-month spending projections. |
| **Smart expense forecasting** | Estimate next-month and category-wise spending from the three most recent completed months, show historical-data confidence, and flag projected current-month budget overruns. |
| **Mitra assistant** | Access the floating finance assistant across authenticated pages without a permanent chat sidebar. |
| **AI finance queries** | Ask natural-language questions using allow-listed, user-scoped financial query plans. |
| **AI spending explanations** | Get concise monthly summaries and practical observations based on deterministic financial calculations. |
| **Savings Coach** | Set a savings target and timeline, then ask Mitra for a personalized plan grounded in recorded income, expenses, categories, and budget overruns. |
| **Dark mode** | Switch between light and dark themes with the preference saved in the browser across refreshes. |

## Spending Intelligence

KharchaKlick uses transaction and budget history to surface signals worth reviewing:

- **Budget overruns:** Identify when recorded spending exceeds a configured budget.
- **Category concentration:** Highlight categories that account for a large share of expenses.
- **Unusual transactions:** Compare a transaction against its category's historical pattern when enough prior observations exist.
- **Spending comparison:** Compare current spending with the user's recent completed-month baseline.
- **Month-end estimate:** Project current-month spending using the observed daily pace.
- **Next-month forecast:** Estimate next month's total and category-wise spending using a three-month historical average, including zero-spend months.
- **Forecast confidence:** Show whether one, two, or all three historical months contain expense activity; estimates are indicative, not guarantees.
- **Month-end projection:** Estimate current-month spending using the available daily spending pace.

These features are intended to explain recorded spending patterns. They are not fraud detection and do not provide financial advice. When there is not enough history for a meaningful comparison, the application indicates that a baseline is still being built.

## AI Capabilities

The AI layer is built around a configurable Ollama client and is designed to keep financial calculations under backend control.

- Centralized model configuration, request timeouts, retries, and error handling.
- Validated request and response schemas using Pydantic.
- Sanitization of user-provided financial text.
- Authenticated AI endpoints for health checks, category suggestions, spending explanations, and financial queries.
- Deterministic calculations and fallback responses when AI is disabled or unavailable.
- Allow-listed query plans and user-scoped financial context; the model does not receive unrestricted database access.

### Mitra and finance conversations

Mitra is a compact floating assistant available throughout the authenticated workspace. The interface avoids a persistent sidebar so it does not take over the main finance screens.

The conversation API supports:

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/ai/chat` | Send a message and optionally continue a conversation. |
| GET | `/ai/conversations` | List the authenticated user's conversations. |
| GET | `/ai/conversations/{conversation_id}` | Retrieve an owned conversation and its messages. |
| DELETE | `/ai/conversations/{conversation_id}` | Delete an owned conversation and its messages. |

Conversation history is loaded server-side. Financial figures are calculated by the backend rather than trusted from model-generated text.

### AI API endpoints

- `GET /ai/health`
- `POST /ai/suggest-category`
- `POST /ai/explain-spending`
- `POST /ai/query`

For configuration details, see [backend/.env.example](backend/.env.example).

## Application Architecture

```mermaid
flowchart LR
    U[User] --> FE[React Frontend]
    FE -->|HTTP / JSON| API[FastAPI REST API]
    API --> AUTH[JWT Authentication]
    API --> DB[(PostgreSQL)]
    API --> DOMAIN[Transactions, Budgets and Analytics]
    API --> AI[AI Services]
    AI --> OLLAMA[Ollama - optional]
    DB --> API
    DOMAIN --> API
    OLLAMA --> AI
    API --> FE
```

The frontend communicates with FastAPI through REST endpoints. FastAPI handles validation, authentication, and application logic; SQLAlchemy manages PostgreSQL persistence. AI services receive controlled financial context prepared by the backend.

## Technology Stack

| Layer | Tools |
|---|---|
| Frontend | React 19, Vite, React Router |
| Styling and UI | Tailwind CSS 4, Lucide React |
| Charts | Recharts |
| Backend | Python, FastAPI, Pydantic |
| Database | PostgreSQL, SQLAlchemy 2.0 |
| Security | JWT, bcrypt |
| AI | Ollama, configurable local language model |
| Testing | Pytest, HTTPX TestClient |

## Project Structure

```text
KharchaKlick/
├── backend/
│   ├── app/
│   │   ├── api/routes/       # Authentication, transactions, budgets, analytics and AI
│   │   ├── core/             # Database, configuration and security
│   │   ├── models/            # SQLAlchemy models
│   │   ├── schemas/           # Pydantic schemas
│   │   └── main.py
│   ├── tests/
│   ├── .env.example
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── App.jsx
│   │   └── main.jsx
│   └── package.json
└── README.md
```

## Run Locally

### Prerequisites

- Python 3.10+
- Node.js and npm
- PostgreSQL
- Ollama (optional, for local model-powered responses)

### 1. Clone the repository

```bash
git clone https://github.com/chowgulesonakshi-lab/KharchaKlick.git
cd KharchaKlick
```

### 2. Configure the backend

Create and activate a virtual environment:

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
```

On macOS or Linux, activate it with:

```bash
source venv/bin/activate
```

Install dependencies and create your environment file:

```powershell
pip install -r requirements.txt
Copy-Item .env.example .env
```

Update the PostgreSQL credentials and JWT settings in `.env`. The example configuration uses:

```env
DB_USER=postgres
DB_PASSWORD=your_postgres_password
DB_HOST=localhost
DB_PORT=5432
DB_NAME=kharchaklick

JWT_SECRET_KEY=replace_with_a_secure_secret_of_at_least_32_characters
JWT_ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

Create the `kharchaklick` PostgreSQL database before starting the API.

Start the backend from the `backend` directory:

```bash
uvicorn app.main:app --reload --port 8000
```

Interactive API documentation: [http://localhost:8000/docs](http://localhost:8000/docs)

### 3. Configure optional AI support

Install and start [Ollama](https://ollama.com/), then pull the model configured in `backend/.env`. The example configuration uses `llama3.2`:

```bash
ollama pull llama3.2
```

Relevant environment settings:

```env
AI_ENABLED=true
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.2
AI_TIMEOUT_SECONDS=30.0
AI_MAX_RETRIES=2
AI_RETRY_BACKOFF_SECONDS=0.5
AI_TEMPERATURE=0.1
```

You can change `OLLAMA_MODEL` to another model available in your Ollama installation. To run without local AI, set `AI_ENABLED=false`; core finance features remain available and AI-backed operations use their configured fallback behavior.

### Receipt OCR setup

Receipt scanning uses the local Tesseract OCR engine through `pytesseract`. Install Tesseract on the machine running the backend and set `TESSERACT_CMD` in `backend/.env` when it is not available on `PATH`. On Windows, a typical executable path is `C:\Program Files\Tesseract-OCR\tesseract.exe`. Restart the backend after configuration. The API accepts JPG, PNG, and WEBP images up to 5 MB. Receipt scans are kept as short-lived review records for 20 minutes; image files and raw OCR text are not persisted. A transaction is created only after the user confirms the edited details.

Receipt API endpoints:

- `POST /receipts/scan` — upload and extract receipt fields.
- `POST /receipts/confirm` — create an expense from the user's reviewed fields.

OCR extraction is best-effort: merchant, date, subtotal, tax, final total, and payment method may be unavailable on unclear or unusual layouts. Line-item extraction is not currently included.

### 4. Start the frontend

Open a second terminal from the repository root:

```bash
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite (usually [http://localhost:5173](http://localhost:5173)).

### 5. Run backend tests

From the repository root, with the backend dependencies installed:

```bash
python -m pytest backend/tests -v
```

## Engineering Highlights

- REST API design with request and response validation.
- JWT authentication and user-level data isolation.
- Relational data modelling with PostgreSQL and SQLAlchemy.
- Search, filtering, sorting, and database-level pagination.
- Backend-calculated financial summaries, comparisons, and projections.
- AI integration with controlled context, validated schemas, retries, and deterministic fallbacks.
- Automated backend tests using Pytest and HTTPX.

## Roadmap

Planned areas for future development:

- Smarter transaction categorization.
- More advanced personalized savings coaching and goal tracking.
- What-if simulations for financial decisions.

---

**Repository:** [chowgulesonakshi-lab/KharchaKlick](https://github.com/chowgulesonakshi-lab/KharchaKlick)

# KharchaKlick

### Personal Finance & Expense Intelligence

KharchaKlick is a full-stack personal finance application that helps users track transactions, stay within budgets, and understand their spending patterns. It combines secure, user-scoped financial records with analytics and rule-based insights that highlight budget overruns, category concentration, and unusual transactions.

**Built with:** React · FastAPI · PostgreSQL · SQLAlchemy · JWT

---

## Why KharchaKlick?

Recording expenses is only the first step. KharchaKlick brings transactions, budgets, and spending insights together so users can move from simply tracking money to understanding their financial habits.

## Key Features

| Area | What it does |
|---|---|
| **Transaction management** | Create, update, delete, search, filter, sort, and paginate income and expense records. |
| **Financial dashboard** | Summarize income, expenses, net balance, category-wise spending, and monthly trends. |
| **Budget tracking** | Set monthly or category budgets and monitor actual spending, remaining balance, and utilization. |
| **Spending insights** | Surface budget overruns, high category concentration, and unusual transactions using category-level spending patterns. |
| **Authentication** | Support registration and login with bcrypt password hashing and JWT-protected API requests. |
| **Data isolation** | Scope financial records to the authenticated user. |

## Unusual Transaction Detection

KharchaKlick includes rule-based checks to help bring noteworthy spending activity to the user's attention:

- **Budget overrun:** Detects when spending exceeds a configured budget.
- **Category concentration:** Highlights when a large share of total spending is concentrated in one category.
- **Unusual transaction:** Compares a transaction with the spending pattern of its category and flags outliers when sufficient transaction history is available.

These checks are designed to make spending patterns easier to review; they are not presented as fraud detection or financial advice.

## Application Architecture

```mermaid
flowchart LR
    U[User] --> FE[React Frontend]
    FE -->|HTTP / JSON| API[FastAPI REST API]
    API --> AUTH[JWT Authentication]
    API --> DB[(PostgreSQL)]
    API --> ANALYTICS[Analytics and Budget Logic]
    DB --> API
    ANALYTICS --> API
    API --> FE
```

The frontend communicates with the backend through REST endpoints. FastAPI handles request validation, authentication, and application logic, while SQLAlchemy manages PostgreSQL persistence.

## Technology Stack

| Layer | Tools |
|---|---|
| Frontend | React 19, Vite, React Router, Axios |
| Styling & UI | Tailwind CSS 4, Lucide React |
| Backend | Python, FastAPI, Pydantic |
| Database | PostgreSQL, SQLAlchemy 2.0 |
| Security | JWT, bcrypt |
| Testing | Pytest, HTTPX TestClient |
| Charts | Recharts |

## Project Structure

```text
KharchaKlick/
├── backend/
│   ├── app/
│   │   ├── api/routes/       # Auth, transactions, budgets, analytics
│   │   ├── core/             # Database, configuration, security
│   │   ├── models/           # SQLAlchemy models
│   │   ├── schemas/          # Pydantic schemas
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

### 1. Clone the repository

```bash
git clone https://github.com/chowgulesonakshi-lab/KharchaKlick.git
cd KharchaKlick
```

### 2. Configure and start the backend

```bash
cd backend
python -m venv venv
```

Activate the environment:

```bash
# Windows PowerShell
.\venv\Scripts\Activate.ps1

# macOS / Linux
source venv/bin/activate
```

Install dependencies and create your environment file:

```bash
pip install -r requirements.txt
cp .env.example .env
```

Set your PostgreSQL credentials and JWT configuration in `.env`:

```env
DB_USER=postgres
DB_PASSWORD=your_postgres_password
DB_HOST=localhost
DB_PORT=5432
DB_NAME=kharchaklick

JWT_SECRET_KEY=your_secure_secret_key_at_least_32_characters
JWT_ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60
```

Start the API:

```bash
uvicorn app.main:app --reload --port 8000
```

Interactive API documentation: **http://localhost:8000/docs**

### 3. Start the frontend

Open another terminal from the repository root:

```bash
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite (usually **http://localhost:5173**).

### 4. Run backend tests

From the repository root:

```bash
python -m pytest backend/tests -v
```

## Engineering Highlights

- REST API design with request and response validation.
- JWT-based authentication and user-level data access control.
- Relational data modelling with PostgreSQL and SQLAlchemy.
- Filtering, sorting, and database-level pagination for transaction records.
- Aggregation-based financial analytics and budget utilization calculations.
- Automated backend tests using Pytest and HTTPX.

## Roadmap

- Personalized suggestions based on transaction history.
- Natural-language queries such as: *"How much did I spend on food over the last three months?"*

---

**Repository:** [chowgulesonakshi-lab/KharchaKlick](https://github.com/chowgulesonakshi-lab/KharchaKlick)

## AI Foundation — Milestone 11

KharchaKlick includes a modular AI foundation powered by Ollama.

- Centralised AI client with configurable model, timeouts, retries, and error handling.
- Structured Pydantic request and response validation.
- Prompt-injection sanitization for user-provided financial text.
- User-scoped financial context using deterministic backend calculations.
- Authenticated endpoints:
  - `/ai/health`
  - `/ai/suggest-category`
  - `/ai/explain-spending`
  - `/ai/query`
- Deterministic fallbacks when AI is disabled or unavailable.

The backend controls all financial database access. The language model does not receive unrestricted database access.

For local AI configuration, refer to `backend/.env.example`.


## AI Finance Chat (Milestone 12)

Authenticated users can start and revisit saved finance conversations through the AI Finance Chat page.

### Chat API

- `POST /ai/chat` — send a message; optionally include `conversation_id` to continue a conversation.
- `GET /ai/conversations` — list the authenticated user's conversations.
- `GET /ai/conversations/{conversation_id}` — retrieve one conversation and its messages.
- `DELETE /ai/conversations/{conversation_id}` — delete an owned conversation and its messages.

Chat uses the existing AI query planner and allow-listed, user-scoped financial queries. The model interprets the question; financial totals are calculated by the backend. Conversation history is loaded server-side and is never accepted as authoritative client context. Ollama downtime uses the existing deterministic query fallback.

Conversation tables are created by the application's existing SQLAlchemy metadata startup mechanism. No new environment variables are required.

## AI Spending Explanations — Milestone 13

The dashboard now offers an on-demand AI explanation alongside deterministic spending intelligence.

- Generates a concise monthly financial summary with key observations and practical next steps.
- Reuses the authenticated `POST /ai/explain-spending` endpoint and the existing Ollama-backed AI service.
- Keeps income, expense, balance, category totals, and budget-overrun figures grounded in backend calculations.
- Displays whether the response came from the configured AI model or the deterministic fallback.
- Handles loading and request errors without blocking the rest of the dashboard.
- Preserves the compact floating Mitra assistant; no permanent chat sidebar is introduced.


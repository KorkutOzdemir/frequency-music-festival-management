# Frequency — Music Festival Management System

Frequency is a full-stack platform for discovering music festivals and managing the operations behind them. It brings festival schedules, artists, ticket sales, customer orders, staff workflows, and event check-in into one web application.

## Product capabilities

- Browse festivals, editions, lineups, stages, and performance schedules.
- Register and sign in to manage customer accounts and tickets.
- Configure festivals, venues, stages, artists, ticket types, and staff through administrative workflows.
- Reserve tickets, place orders, and manage payment and refund workflows.
- Check in ticket holders through the staff interface.
- Enforce reservation expiry, ticket availability, and schedule conflict rules in the API.

## Technology

| Area | Stack |
| --- | --- |
| Web client | React, TypeScript, Vite, Tailwind CSS |
| API | Python, FastAPI, Pydantic |
| Database | Microsoft SQL Server via `pyodbc` |
| Authentication | JWT bearer tokens and Argon2 password hashing |

## Repository layout

```text
backend/
  app/                 FastAPI application, routers, services, and validation
  tests/               Backend unit tests
  requirements.txt     Python dependencies
frontend/
  src/                 React application
  package.json         Frontend scripts and dependencies
```

## Requirements

- Python 3.10 or later
- Node.js 20.19+ or 22.12+
- Microsoft SQL Server and a compatible Microsoft ODBC Driver
- A database initialized with the tables, user-defined table types, and stored procedures expected by the API

> Database schema and seed scripts are not included in this repository. Configure a compatible database before starting the API.

## Run locally

### 1. Configure the API

From the repository root, create a Python environment and install the backend dependencies:

```powershell
cd backend
py -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend/.env` with your SQL Server settings. Set `DB_TRUSTED_CONNECTION=yes` for Windows integrated authentication, or set it to `no` and provide `DB_USER` and `DB_PASSWORD` for SQL authentication. Replace `JWT_SECRET_KEY` with a unique random value of at least 32 bytes.

Start the API from the `backend` directory:

```powershell
uvicorn app.main:app --reload
```

The API is available at `http://127.0.0.1:8000`; interactive API documentation is at `http://127.0.0.1:8000/docs`.

### 2. Configure the web client

In a second terminal, from the repository root:

```powershell
cd frontend
npm ci
Copy-Item .env.example .env
npm run dev
```

The Vite development server prints the local URL when it starts. Set `VITE_API_URL` in `frontend/.env` when the API runs at a different address. Add the frontend origin to `CORS_ALLOWED_ORIGINS` in `backend/.env` when using a non-default host or port.

## Useful commands

Run the frontend production build and linter from `frontend/`:

```bash
npm run build
npm run lint
```

Run the backend unit tests from `backend/`:

```bash
python -m unittest discover -s tests
```

## Configuration and security

- Keep `.env` files, credentials, signing keys, and database connection details out of source control. The `.env.example` files contain placeholders only.
- The demo password reset utility is disabled unless `ALLOW_DEMO_PASSWORD_RESET=yes` is explicitly set. Supply unique passwords through local environment variables before using it.
- Restrict `CORS_ALLOWED_ORIGINS` to the frontend origins you control in a deployed environment.

## License

No license has been assigned yet. Contact the project owners before reusing or distributing this work.

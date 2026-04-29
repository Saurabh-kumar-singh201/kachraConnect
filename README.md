# KachraConnect

KachraConnect is a smart waste management platform prototype with a separate frontend and backend.

## Project Structure

```text
kachraConnect/
├─ frontend/
│  ├─ index.html
│  ├─ auth.html
│  ├─ report.html
│  ├─ dashboard.html
│  ├─ style.css
│  ├─ script.js
│  ├─ server.js
│  └─ package.json
├─ backend/
│  ├─ server.js
│  ├─ package.json
│  ├─ package-lock.json
│  ├─ data/
│  ├─ uploads/
│  └─ src/
│     ├─ auth.js
│     └─ store.js
└─ README.md
```

## Tech Overview

- Frontend: static HTML, CSS, and JavaScript served locally through a lightweight Node server
- Backend: Node.js + Express API
- Auth: JWT
- File uploads: Multer
- Storage: local JSON files in `backend/data/`

## Run the Project

Open two terminals.

### 1. Start the backend

```powershell
cd backend
npm install
npm start
```

The backend runs on:

```text
http://localhost:4000
```

Health check:

```text
http://localhost:4000/api/health
```

### 2. Start the frontend

```powershell
cd frontend
npm run dev
```

The frontend runs on:

```text
http://localhost:3000
```

## Main Frontend Pages

- `http://localhost:3000/`
- `http://localhost:3000/auth.html`
- `http://localhost:3000/report.html`
- `http://localhost:3000/dashboard.html`

## Main API Endpoints

- `GET /api/health`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/newsletter`
- `POST /api/reports`
- `GET /api/dashboard`

## Notes

- The frontend is already configured to call the backend at `http://localhost:4000/api`.
- Reports require login first because they use JWT auth.
- Uploaded report photos are stored in `backend/uploads/`.
- App data is currently stored in local JSON files for a simple working local setup.

## Next Upgrade Ideas

- Replace JSON storage with MongoDB
- Add real Google auth
- Add proper map integration with Leaflet or Google Maps
- Add admin and sanitation-worker dashboards
- Add notification persistence and report status management

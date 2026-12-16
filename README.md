# Nemo AI — Personal Finance Companion

An end-to-end **React Native (Expo)** + **Node.js / Express** + **SQLite** personal finance companion prototype built to match every requirement of the Nemo AI Hackathon Assignment.

## Project Structure

- `backend/` — Node.js + Express REST API, built-in `node:sqlite` relational database (`backend/data/nemo.db`), PDF bank statement parser (`pdf-parse` + `pdfkit` sample generator), and grounded Nemo AI engine (supports `GEMINI_API_KEY` / `OPENAI_API_KEY` or built-in deterministic financial reasoning).
- `mobile/` — React Native + Expo SDK 58 TypeScript app featuring the animated SVG **NemoAvatar** mascot, Splash/Intro, Auth + Demo Login, Manual & Voice Onboarding, PDF Statement Upload & Review, Financial Dashboard (with Actual vs Estimate provenance), Income/Expense/Budget/Goals management, Context-Aware Nemo Chat + History, Notifications, and Settings.

## Running Locally

### 1. Start Backend
```bash
cd backend
npm install
npm start
# Runs on http://localhost:4000
```

### 2. Run Backend Integration Tests
```bash
cd backend
npm test
```

### 3. Start Expo Mobile App
```bash
cd mobile
npm install
npx expo start
# Press 'w' for Web, 'a' for Android Emulator, or scan QR in Expo Go
```
> **Testing on a physical phone via Expo Go:** Open **Settings -> Backend Connection** in the app and set the server URL to `http://<YOUR_PC_LAN_IP>:4000/api`.

## Building APK / TestFlight
Configured in `mobile/eas.json`:
```bash
cd mobile
npx eas build -p android --profile preview   # Builds downloadable .apk
npx eas build -p ios --profile production    # For TestFlight submission
```

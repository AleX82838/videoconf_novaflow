
# NovaFlow Videoconf (Free)

Proyecto demo: plataforma de videoconferencias con estilo NovaFlow (negro + dorado).

Características incluidas:
- WebRTC peer-to-peer mesh (suitable for small group calls)
- Socket.io signaling server (backend)
- Screen sharing (getDisplayMedia)
- Active speaker detection using Web Audio API
- Chat (Socket.io)
- Capture mosaic (html2canvas)
- Participants list and reconnection logic
- Simple UI styled to match NovaFlow look

**Deploy**
- Frontend: Vercel / Netlify (build: `npm run build`, dist = `dist`)
- Backend: Render / Railway (start: `node index.js`)

**Run locally**
- Backend: `cd backend && npm install && npm start`
- Frontend: `cd frontend && npm install && npm run dev`
- Set VITE_SIGNALING_SERVER env var in frontend to the backend URL if needed.

Logo copied from user upload to `frontend/public/novaflow.png`.

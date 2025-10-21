import React, { useState } from 'react'
import Room from './Room'

export default function App(){
  const [roomId, setRoomId] = useState('')
  const [userName, setUserName] = useState('')
  const [joined, setJoined] = useState(false)

  return (
    <div className="app-root">
      <div className="center-card">
        <img src="/novaflow.png" alt="NovaFlow" className="logo" />
        <h1 className="title">NovaFlow Videoconf</h1>
        {!joined ? (
          <div className="form">
            <input className="input" placeholder="Tu nombre" value={userName} onChange={e=>setUserName(e.target.value)} />
            <input className="input" placeholder="ID de sala (ej: salon-123) o vacío para generar" value={roomId} onChange={e=>setRoomId(e.target.value)} />
            <div style={{display:'flex', gap:10}}>
              <button className="btn gold" onClick={()=>{ if(userName){ setJoined(true) }}}>Entrar</button>
              <button className="btn outline" onClick={()=>setRoomId('room-'+Math.random().toString(36).slice(2,9))}>Generar sala</button>
            </div>
          </div>
        ) : (
          <Room roomId={roomId} userName={userName} onLeave={()=>setJoined(false)} />
        )}
      </div>
    </div>
  )
}

import React, { useEffect, useRef, useState } from 'react'
import { createSignaling, createPeerConnection } from './webrtc'
import { v4 as uuidv4 } from 'uuid'

const SIGNALING_SERVER = import.meta.env.VITE_SIGNALING_SERVER || 'http://localhost:3001'

function formatTime(ts){
  const d = new Date(ts)
  return d.toLocaleTimeString()
}

export default function Room({ roomId: initialRoomId, userName, onLeave }){
  const [roomId, setRoomId] = useState(initialRoomId || 'room-'+uuidv4().slice(0,8))
  const localRef = useRef()
  const remoteRefs = useRef({}) // map socketId -> videoRef
  const pcRefs = useRef({}) // map socketId -> pc
  const socketRef = useRef()
  const localStreamRef = useRef()
  const [participants, setParticipants] = useState([])
  const [chat, setChat] = useState([])
  const [message, setMessage] = useState('')
  const [screenSharing, setScreenSharing] = useState(false)
  const screenTrackRef = useRef(null)
  const audioAnalyzers = useRef({}) // socketId -> analyser nodes
  const [activeSpeaker, setActiveSpeaker] = useState(null)
  const statsRef = useRef({})

  useEffect(() => {
    async function start(){
      const socket = createSignaling(SIGNALING_SERVER)
      socketRef.current = socket

      // get local stream
      const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      localStreamRef.current = s
      localRef.current.srcObject = s

      socket.emit('join-room', { roomId, userName })

      socket.on('participants', list => {
        setParticipants(list)
        // create peer connections to new participants (simple mesh for demo)
        list.forEach(p => {
          if(p.id === socket.id) return
          if(!pcRefs.current[p.id]) createConnectionFor(p.id, socket)
        })
      })

      socket.on('user-joined', ({ socketId, name }) => {
        // another user joined - create connection if not exists
        if(socketId !== socket.id && !pcRefs.current[socketId]) createConnectionFor(socketId, socket)
      })

      socket.on('signal', async ({ from, data }) => {
        if(!pcRefs.current[from]) await createConnectionFor(from, socket, false)
        const pc = pcRefs.current[from]
        try {
          if(data.type === 'offer'){
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp))
            const answer = await pc.createAnswer()
            await pc.setLocalDescription(answer)
            socket.emit('signal', { toSocketId: from, data: { type: 'answer', sdp: answer } })
          } else if(data.type === 'answer'){
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp))
          } else if(data.type === 'candidate'){
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate))
          }
        } catch(e){ console.warn('signal handling error', e) }
      })

      socket.on('chat', (m) => {
        setChat(c => [...c, m])
      })

      socket.on('disconnect', ()=>{
        console.log('socket disconnected')
      })
    }

    start().catch(console.error)

    // cleanup on leave
    return () => {
      if(socketRef.current) socketRef.current.emit('leave-room', { roomId })
      Object.values(pcRefs.current).forEach(pc => pc.close())
      if(localStreamRef.current) localStreamRef.current.getTracks().forEach(t=>t.stop())
    }
  }, [roomId])

  async function createConnectionFor(peerId, socket, createOffer = true){
    const pc = createPeerConnection()
    pcRefs.current[peerId] = pc

    // add local tracks
    localStreamRef.current.getTracks().forEach(track => pc.addTrack(track, localStreamRef.current))

    pc.ontrack = (ev) => {
      // create or update video element for peer
      let ref = remoteRefs.current[peerId]
      if(!ref){
        const v = document.createElement('video')
        v.autoplay = true; v.playsInline = true
        v.id = 'video-'+peerId
        v.className = 'peer-video'
        document.getElementById('remote-videos').appendChild(v)
        remoteRefs.current[peerId] = v

        // setup audio analysis for active speaker detection
        try{
          const audioCtx = new (window.AudioContext || window.webkitAudioContext)()
          const src = audioCtx.createMediaStreamSource(ev.streams[0])
          const analyser = audioCtx.createAnalyser()
          analyser.fftSize = 256
          src.connect(analyser)
          audioAnalyzers.current[peerId] = { audioCtx, analyser }
          // start measuring
          measureLevels()
        }catch(e){ console.warn('audio analysis setup failed', e) }
      }
      remoteRefs.current[peerId].srcObject = ev.streams[0]
    }

    pc.onicecandidate = (e) => {
      if(e.candidate) socketRef.current.emit('signal', { toSocketId: peerId, data: { type: 'candidate', candidate: e.candidate } })
    }

    // gather stats periodically for this pc
    setInterval(async ()=>{
      try {
        const stats = await pc.getStats()
        // store a small subset
        stats.forEach(report => {
          if(report.type === 'outbound-rtp' || report.type === 'inbound-rtp') {
            statsRef.current[peerId] = { bitrate: report.bytesSent || report.bytesReceived, timestamp: report.timestamp }
          }
        })
      } catch(e){}
    }, 5000)

    if(createOffer){
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      socketRef.current.emit('signal', { toSocketId: peerId, data: { type: 'offer', sdp: offer } })
    }
  }

  function measureLevels(){
    // compute levels for each analyser and set activeSpeaker
    const ids = Object.keys(audioAnalyzers.current)
    if(ids.length === 0) return
    let topId = null, topLevel = 0
    ids.forEach(id => {
      try{
        const analyser = audioAnalyzers.current[id].analyser
        const arr = new Uint8Array(analyser.frequencyBinCount)
        analyser.getByteFrequencyData(arr)
        // compute rms like value
        let sum = 0; for(let i=0;i<arr.length;i++) sum += arr[i]*arr[i]
        const rms = Math.sqrt(sum/arr.length)
        if(rms > topLevel && rms > 10){ topLevel = rms; topId = id }
      }catch(e){}
    })
    if(topId) setActiveSpeaker(topId)
    // schedule next measure
    setTimeout(measureLevels, 200)
  }

  async function toggleScreenShare(){
    if(!screenSharing){
      const s = await navigator.mediaDevices.getDisplayMedia({ video: true })
      const track = s.getTracks()[0]
      screenTrackRef.current = track
      // replace sender track on all peer connections
      Object.values(pcRefs.current).forEach(pc => {
        const sender = pc.getSenders().find(s => s.track && s.track.kind === 'video')
        if(sender) sender.replaceTrack(track)
      })
      setScreenSharing(true)
      track.onended = () => {
        stopScreenShare()
      }
    } else {
      stopScreenShare()
    }
  }

  function stopScreenShare(){
    if(screenTrackRef.current){
      const camTrack = localStreamRef.current.getVideoTracks()[0]
      Object.values(pcRefs.current).forEach(pc => {
        const sender = pc.getSenders().find(s => s.track && s.track.kind === 'video')
        if(sender) sender.replaceTrack(camTrack)
      })
      screenTrackRef.current.stop()
      screenTrackRef.current = null
    }
    setScreenSharing(false)
  }

  function sendMessage(){
    if(!message) return
    socketRef.current.emit('chat', { roomId, message, from: userName })
    setMessage('')
  }

  async function captureCanvas(){
    const el = document.getElementById('mosaic')
    if(window.html2canvas){
      const canvas = await window.html2canvas(el)
      const data = canvas.toDataURL('image/png')
      const a = document.createElement('a')
      a.href = data; a.download = 'novaflow_capture.png'; document.body.appendChild(a); a.click(); a.remove()
    } else {
      alert('html2canvas no disponible')
    }
  }

  return (
    <div className="room-root">
      <div className="room-header">
        <div><strong className="gold">Sala:</strong> {roomId}</div>
        <div className="controls">
          <button className="btn outline" onClick={toggleScreenShare}>{screenSharing ? 'Detener pantalla' : 'Compartir pantalla'}</button>
          <button className="btn gold" onClick={captureCanvas}>Capture</button>
          <button className="btn red" onClick={()=>{ onLeave(); if(socketRef.current) socketRef.current.emit('leave-room', { roomId }) }}>Salir</button>
        </div>
      </div>

      <div id="mosaic" className="mosaic">
        <div className="local-tile">
          <video ref={localRef} autoPlay muted playsInline className={'local-video ' + (activeSpeaker===socketRef.current?.id ? 'active' : '')} />
          <div className="tile-name">{userName} (tú)</div>
        </div>
        <div id="remote-videos" className="remote-grid">
          {/* dynamic remote video elements are appended here by code */}
        </div>
      </div>

      <div className="side-panel">
        <div className="participants">
          <h4 className="gold">Participantes</h4>
          <ul>
            {participants.map(p => (
              <li key={p.id} className={activeSpeaker===p.id ? 'speaking' : ''}>{p.name} {p.id===socketRef.current?.id? '(tú)': ''}</li>
            ))}
          </ul>
        </div>

        <div className="chat">
          <h4 className="gold">Chat</h4>
          <div className="chat-window">
            {chat.map((m,i)=> <div key={i} className="chat-msg"><strong>{m.from}</strong> <span className="time">[{formatTime(m.ts)}]</span><div>{m.message}</div></div>)}
          </div>
          <div className="chat-input">
            <input value={message} onChange={e=>setMessage(e.target.value)} placeholder="Mensaje..." />
            <button className="btn gold" onClick={sendMessage}>Enviar</button>
          </div>
        </div>
      </div>
    </div>
  )
}

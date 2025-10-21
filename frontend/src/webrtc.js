import { io } from 'socket.io-client'
const configuration = { iceServers: [ { urls: 'stun:stun.l.google.com:19302' } ] }

export function createSignaling(serverUrl){
  return io(serverUrl, { reconnection: true, transports: ['websocket','polling'] })
}

export function createPeerConnection(){
  return new RTCPeerConnection(configuration)
}

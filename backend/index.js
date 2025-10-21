const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// In-memory room list (for demo). For production use a DB.
const rooms = {};

io.on('connection', (socket) => {
  console.log('socket connected', socket.id);

  socket.on('join-room', ({ roomId, userName }) => {
    if (!roomId) roomId = uuidv4();
    socket.join(roomId);
    if (!rooms[roomId]) rooms[roomId] = [];
    rooms[roomId].push({ id: socket.id, name: userName });
    io.to(roomId).emit('participants', rooms[roomId]);
    socket.to(roomId).emit('user-joined', { socketId: socket.id, name: userName });
    // keep roomId on socket for cleanup
    socket.data.roomId = roomId;
    socket.data.name = userName;
  });

  socket.on('signal', ({ toSocketId, data }) => {
    io.to(toSocketId).emit('signal', { from: socket.id, data });
  });

  socket.on('chat', ({ roomId, message, from }) => {
    io.to(roomId).emit('chat', { from, message, ts: Date.now() });
  });

  socket.on('leave-room', ({ roomId }) => {
    socket.leave(roomId);
    if (rooms[roomId]) {
      rooms[roomId] = rooms[roomId].filter(u => u.id !== socket.id);
      io.to(roomId).emit('participants', rooms[roomId]);
    }
  });

  socket.on('disconnect', () => {
    const roomId = socket.data.roomId;
    if (roomId && rooms[roomId]) {
      rooms[roomId] = rooms[roomId].filter(u => u.id !== socket.id);
      io.to(roomId).emit('participants', rooms[roomId]);
    }
    console.log('socket disconnected', socket.id);
  });
});

app.get('/', (req, res) => res.send('NovaFlow Videoconf Signaling Server'));

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => console.log('Signaling server listening on', PORT));
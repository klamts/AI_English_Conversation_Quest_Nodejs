const express = require('express');
const http = require('http');
const { Server } = require("socket.io");
const path = require('path');
const cors = require('cors'); // ✅ thêm cors

const app = express();
const server = http.createServer(app);

const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'https://klamts.github.io',
  'https://google-labs-studio-project-proxy.googleusercontent.com'
];

const io = new Server(server, {  // ✅ sửa lại đúng class
  cors: {
    origin: (origin, callback) => {
      if (!origin) return callback(null, true); // request từ non-browser

      try {
        if (allowedOrigins.includes(origin)) {
          return callback(null, true);
        }

        // Cho phép *.usercontent.goog
        const hostname = new URL(origin).hostname;
        const parts = hostname.split('.');
        const domainSuffix = parts.slice(-2).join('.');
        if (domainSuffix === 'usercontent.goog') {
          return callback(null, true);
        }

        return callback(new Error('CORS not allowed'));
      } catch (err) {
        return callback(new Error('Invalid origin'));
      }
    },
    methods: ['GET', 'POST'],
    credentials: true,
  }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

const rooms = {};

io.on('connection', (socket) => {
  console.log(`User connected: ${socket.id}`);

  socket.on('create-room', (playerData) => {
    const roomId = Math.random().toString(36).substring(2, 8).toUpperCase();
    socket.join(roomId);
    
    rooms[roomId] = {
      players: {
        [socket.id]: { ...playerData, id: socket.id }
      }
    };
    
    socket.roomId = roomId;

    console.log(`Room ${roomId} created by ${socket.id}`);
    socket.emit('room-created', { roomId, players: rooms[roomId].players });
  });

  socket.on('join-room', ({ roomId, playerData }) => {
    if (rooms[roomId]) {
      socket.join(roomId);
      rooms[roomId].players[socket.id] = { ...playerData, id: socket.id };
      socket.roomId = roomId;

      console.log(`User ${socket.id} joined room ${roomId}`);
      
      socket.emit('room-joined', { roomId, players: rooms[roomId].players });
      socket.to(roomId).emit('player-joined', { playerId: socket.id, playerData: rooms[roomId].players[socket.id] });
    } else {
      socket.emit('room-error', { message: 'Room not found.' }); // ✅ đổi event name
    }
  });
  
  socket.on('player-move', (position) => {
    if (socket.roomId && rooms[socket.roomId] && rooms[socket.roomId].players[socket.id]) {
      rooms[socket.roomId].players[socket.id].position = position;
      socket.to(socket.roomId).emit('player-moved', { playerId: socket.id, position });
    }
  });
  
  socket.on('send-chat-message', ({ text, audioDataUrl }) => {
    if(socket.roomId) {
      console.log(`Message in room ${socket.roomId} from ${socket.id}`);
      io.to(socket.roomId).emit('new-chat-message', {
        characterId: socket.id,
        text,
        audioDataUrl,
        timestamp: Date.now()
      });
    }
  });

  socket.on('disconnect', () => {
    console.log(`User disconnected: ${socket.id}`);
    if (socket.roomId && rooms[socket.roomId]) {
      socket.to(socket.roomId).emit('player-left', { playerId: socket.id });
      delete rooms[socket.roomId].players[socket.id];
      
      if (Object.keys(rooms[socket.roomId].players).length === 0) {
        console.log(`Room ${socket.roomId} is empty, deleting.`);
        delete rooms[socket.roomId];
      }
    }
  });
});
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', timestamp: Date.now() });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Server running on port ${PORT}`);
});

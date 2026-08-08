// src/server.js
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');

const config = require('./config');
const socketAuth = require('./middlewares/socketAuth');
const handleConnection = require('./handlers/connection');
const priceFeedService = require('./services/priceFeed.service');

const app = express();
const server = http.createServer(app);

app.use(express.static('public'));

// FIX : route de développement UNIQUEMENT — permet au dashboard de test
// d'obtenir un JWT valide sans dépendre d'un service Auth séparé.
// Désactivée automatiquement dès que NODE_ENV=production.
if (process.env.NODE_ENV !== 'production') {
  app.get('/dev/token', (req, res) => {
    const userId = req.query.userId || `guest_${crypto.randomBytes(3).toString('hex')}`;
    const token = jwt.sign({ userId }, config.jwtSecret, { expiresIn: '2h' });
    res.json({ token, userId });
  });
}

// FIX : CORS restreint au lieu de '*'
const io = new Server(server, {
  cors: {
    origin: config.clientUrl,
    methods: ['GET', 'POST']
  },
  pingTimeout: 20000,
  pingInterval: 25000
});

io.use(socketAuth);

io.on('connection', (socket) => {
  handleConnection(io, socket);

  // FIX : les événements chaos:* contournent volontairement le RateLimiter
  // (c'est le but : pouvoir saturer le serveur pour l'observer depuis le
  // dashboard). Ils sont donc strictement limités au développement.
  if (config.chaosEnabled) {
    socket.on('chaos:ping', (data) => socket.broadcast.emit('chaos:ping', data));
    socket.on('chaos:spam_event', (data) => socket.broadcast.emit('chaos:spam_event', data));
    socket.on('chaos:ack_request', (data) => socket.broadcast.emit('chaos:ack_request', data));
    socket.on('chaos:ack_response', (data) => socket.broadcast.emit('chaos:ack_response', data));
  }
});

priceFeedService.start(io);

server.listen(config.port, () => {
  console.log(`\n==================================================`);
  console.log(`🚀 Real-Time Event Engine opérationnel sur port : ${config.port}`);
  console.log(`🔒 Authentification, RateLimiting & SessionStore activés`);
  console.log(`🧪 Chaos testing : ${config.chaosEnabled ? 'ACTIVÉ' : 'désactivé'}`);
  console.log(`==================================================\n`);
});

const gracefulShutdown = async (signal) => {
  console.log(`\n[Shutdown] ⚠️ Signal '${signal}' reçu. Arrêt progressif du moteur...`);
  priceFeedService.stop();

  console.log('[Shutdown] 📢 Broadcast de l\'événement d\'extinction aux clients...');
  io.emit('engine:shutdown', { message: 'Serveur en cours de maintenance. Reconnexion automatique à venir.' });

  io.close(() => {
    console.log('[Shutdown] ✅ Serveur Socket.io fermé.');
  });

  server.close(() => {
    console.log('[Shutdown] ✅ Serveur HTTP fermé avec succès.');
    process.exit(0);
  });

  setTimeout(() => {
    console.error('[Shutdown] 💥 Timeout d\'arrêt (10s) dépassé. Extinction forcée.');
    process.exit(1);
  }, 10000);
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
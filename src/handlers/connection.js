// src/handlers/connection.js
const crypto = require('crypto');
const sessionStore = require('../core/SessionStore');
const ackManager = require('../core/AckManager');
const EVENTS = require('../constants/events');
const registerEventHandlers = require('./events');

const handleConnection = (io, socket) => {
  const userId = socket.userId;

  console.log(`[Lifecycle] 🔌 Nouvel onglet/appareil connecté - SocketID: '${socket.id}' | UserID: '${userId}'`);

  sessionStore.addSession(userId, socket.id);

  const userRoom = `user:${userId}`;
  socket.join(userRoom);

  // FIX : la confirmation de session passe maintenant par AckManager.sendWithAck
  // au lieu d'un simple socket.emit. Le serveur retente automatiquement
  // (backoff exponentiel) tant que le client n'a pas confirmé la réception —
  // c'est la première utilisation réelle du mécanisme de fiabilité codé dans AckManager.
  ackManager.sendWithAck(socket, EVENTS.SYSTEM.READY, {
    eventId: crypto.randomUUID(),
    socketId: socket.id,
    userId,
    connectedSocketsCount: sessionStore.getSockets(userId).length,
    timestamp: Date.now()
  });

  registerEventHandlers(io, socket);

  socket.on('disconnect', (reason) => {
    console.log(`[Lifecycle] 🔴 Socket déconnecté: '${socket.id}' (Raison: ${reason})`);
    sessionStore.removeSession(userId, socket.id);
    socket.leave(userRoom);
  });
};

module.exports = handleConnection;
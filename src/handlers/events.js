// src/handlers/events.js
const rateLimiter = require('../core/RateLimiter');
const ackManager = require('../core/AckManager');
const EVENTS = require('../constants/events');

const safeHandler = (socket, handlerFn, options = {}) => {
  return async (payload = {}, ackCallback) => {
    const rateCheck = rateLimiter.consume(socket);
    if (!rateCheck.allowed) {
      socket.emit(EVENTS.SYSTEM.ERROR, {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Trop de requêtes envoyées. Veuillez ralentir.',
        remainingTokens: rateCheck.remainingTokens
      });
      return;
    }

    if (options.isCritical) {
      const eventId = payload.eventId;

      if (!eventId) {
        socket.emit(EVENTS.SYSTEM.ERROR, {
          code: 'MISSING_EVENT_ID',
          message: 'Les opérations critiques exigent un UUID (eventId).'
        });
        return;
      }

      if (!ackManager.isNewEvent(eventId)) {
        if (typeof ackCallback === 'function') {
          ackCallback({ status: 'ALREADY_PROCESSED', eventId });
        }
        return;
      }
    }

    try {
      await handlerFn(payload, ackCallback);
    } catch (error) {
      console.error(`[Events] ❌ Erreur lors du traitement d'un événement sur socket ${socket.id}:`, error);
      socket.emit(EVENTS.SYSTEM.ERROR, {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Une erreur interne est survenue.'
      });
    }
  };
};

const registerEventHandlers = (io, socket) => {

  // --- A. Abonnement à un Canal / Room ---
  socket.on(EVENTS.CHANNELS.SUBSCRIBE, safeHandler(socket, (payload) => {
    const { channelName } = payload;

    if (!channelName || typeof channelName !== 'string') return;

    // FIX SÉCURITÉ : blocage explicite des rooms privées ("user:<id>") et
    // whitelist stricte des canaux publics — avant, n'importe quel client
    // authentifié pouvait rejoindre la room privée de n'importe quel autre utilisateur.
    if (channelName.startsWith('user:') || !EVENTS.CHANNELS.ALLOWED.includes(channelName)) {
      socket.emit(EVENTS.SYSTEM.ERROR, {
        code: 'FORBIDDEN_CHANNEL',
        message: `Le canal '${channelName}' n'existe pas ou n'est pas autorisé.`
      });
      return;
    }

    socket.join(channelName);
    console.log(`[Channel] 📡 Socket '${socket.id}' (User: ${socket.userId}) a rejoint la room: ${channelName}`);
    socket.emit('channel:subscribed', { channel: channelName, timestamp: Date.now() });
  }));

  // --- B. Désabonnement d'un Canal / Room ---
  socket.on(EVENTS.CHANNELS.UNSUBSCRIBE, safeHandler(socket, (payload) => {
    const { channelName } = payload;
    if (!channelName || typeof channelName !== 'string') return;

    socket.leave(channelName);
    console.log(`[Channel] 🔌 Socket '${socket.id}' a quitté la room: ${channelName}`);
    socket.emit('channel:unsubscribed', { channel: channelName, timestamp: Date.now() });
  }));

  // --- C. Événement Critique avec Garantie de Traitement ---
  socket.on(EVENTS.TRANSACTION.CRITICAL, safeHandler(socket, (payload, ackCallback) => {
    console.log(`[CriticalTx] ⚡ Traitement de l'événement critique ID '${payload.eventId}' pour l'utilisateur ${socket.userId}`);

    const result = {
      status: 'SUCCESS',
      eventId: payload.eventId,
      processedAt: new Date().toISOString()
    };

    if (typeof ackCallback === 'function') {
      ackCallback(result);
    }
  }, { isCritical: true }));

  // --- D. Ping / Pong (Latence) ---
  socket.on(EVENTS.SYSTEM.PING, safeHandler(socket, (payload, ackCallback) => {
    if (typeof ackCallback === 'function') {
      ackCallback({ serverTime: Date.now() });
    }
  }));
};

module.exports = registerEventHandlers;
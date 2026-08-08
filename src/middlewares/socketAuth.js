// src/middlewares/socketAuth.js
const jwt = require('jsonwebtoken');
const config = require('../config');

const socketAuth = (socket, next) => {
  try {
    const token = socket.handshake.auth?.token
               || socket.handshake.headers?.authorization?.split(' ')[1];

    if (!token) {
      console.warn(`[Auth] 🔴 Connexion refusée (Token manquant) - IP: ${socket.handshake.address}`);
      return next(new Error('AUTHENTICATION_FAILED: Token manquant.'));
    }

    // Plus de fallback par défaut : config.jwtSecret est garanti défini
    // (le serveur refuse de démarrer sinon, voir config/index.js).
    const decodedPayload = jwt.verify(token, config.jwtSecret);

    if (!decodedPayload.userId) {
      console.warn(`[Auth] 🔴 Connexion refusée (Payload invalide) - IP: ${socket.handshake.address}`);
      return next(new Error('AUTHENTICATION_FAILED: Le token ne contient pas de userId.'));
    }

    socket.userId = decodedPayload.userId;

    console.log(`[Auth] 🟢 Handshake réussi pour l'utilisateur : ${socket.userId}`);
    next();

  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      console.warn(`[Auth] 🟡 Connexion refusée (Token expiré) - IP: ${socket.handshake.address}`);
      return next(new Error('AUTHENTICATION_FAILED: Token expiré. Veuillez vous reconnecter.'));
    }

    console.error(`[Auth] 🔴 Connexion refusée (Erreur JWT) : ${error.message}`);
    return next(new Error('AUTHENTICATION_FAILED: Token invalide.'));
  }
};

module.exports = socketAuth;
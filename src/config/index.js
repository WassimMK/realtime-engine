// src/config/index.js
require('dotenv').config();

if (!process.env.JWT_SECRET) {
  // On arrête volontairement le serveur plutôt que de retomber sur un
  // secret par défaut codé en dur (erreur commise sur les projets précédents).
  throw new Error('JWT_SECRET manquant dans .env — arrêt du serveur.');
}

module.exports = {
  port: process.env.PORT || 3000,
  jwtSecret: process.env.JWT_SECRET,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:3000',
  // Active les événements chaos:* (dashboard de test de charge).
  // Désactivé automatiquement en production sauf activation explicite.
  chaosEnabled: process.env.CHAOS_ENABLED === 'true' || process.env.NODE_ENV !== 'production',
  rateLimitCapacity: parseInt(process.env.RATE_LIMIT_CAPACITY, 10) || 10,
  rateLimitRefillRate: parseInt(process.env.RATE_LIMIT_REFILL_RATE, 10) || 2,
  ackTimeoutMs: parseInt(process.env.ACK_TIMEOUT_MS, 10) || 5000,
  maxAckRetries: parseInt(process.env.MAX_ACK_RETRIES, 10) || 3
};
// src/constants/events.js
module.exports = {
  SYSTEM: {
    READY: 'engine:ready',
    PING: 'engine:ping',
    ERROR: 'engine:error'
  },
  CHANNELS: {
    SUBSCRIBE: 'channel:subscribe',
    UNSUBSCRIBE: 'channel:unsubscribe',
    // Liste blanche des canaux publics accessibles via channel:subscribe.
    // Le préfixe "user:" est réservé aux rooms privées créées
    // automatiquement à la connexion et n'est JAMAIS accessible ici.
    ALLOWED: ['market']
  },
  FEEDS: {
    METRICS: 'feed:metrics',
    MARKET_TICK: 'feed:market_tick'
  },
  TRANSACTION: {
    CRITICAL: 'event:critical'
  }
};
// src/core/RateLimiter.js
const config = require('../config');

class RateLimiter {
  constructor(options = {}) {
    // 1. Configuration des jetons
    this.capacity = options.capacity || config.rateLimitCapacity || 10;   // Nombre max de jetons dans le seau
    this.refillRate = options.refillRate || config.rateLimitRefillRate || 2; // Jetons rajoutés par seconde
    this.gcIntervalMs = options.gcIntervalMs || 5 * 60 * 1000;           // Nettoyage RAM toutes les 5 minutes

    // 2. Registre des seaux en mémoire RAM : Map<identifierKey, { tokens: number, lastRefill: number }>
    this.buckets = new Map();

    // 3. Démarrage du Garbage Collector pour éviter le leak de mémoire des IPs éphémères
    this._startGarbageCollector();
  }

  /**
   * GESTION HYBRIDE : Identifie l'émetteur de manière intelligente.
   * Si l'utilisateur est authentifié -> 'usr:userId'
   * Sinon (handshake/invité) -> 'ip:adresse_ip'
   * 
   * @param {Object} socket - Le socket WebSocket du client
   * @returns {string} Clé unique pour la Map
   */
  _getIdentifierKey(socket) {
    if (socket.userId) {
      return `usr:${socket.userId}`;
    }

    // Récupération propre de l'IP (gère les proxys / Reverse Proxy type NGINX ou Cloudflare)
    const clientIp = socket.handshake?.headers['x-forwarded-for']?.split(',')[0]?.trim()
      || socket.handshake?.address
      || socket.id;

    return `ip:${clientIp}`;
  }

  /**
   * Calcul dynamique du rechargement de jetons basé sur le temps écoulé depuis la dernière requête.
   * 
   * @param {Object} bucket - L'objet seau { tokens, lastRefill }
   */
  _refillBucket(bucket) {
    const now = Date.now();
    const elapsedTimeInSeconds = (now - bucket.lastRefill) / 1000;

    if (elapsedTimeInSeconds > 0) {
      // Calcul du nombre de nouveaux jetons à ajouter
      const tokensToAdd = elapsedTimeInSeconds * this.refillRate;
      
      // On s'assure de ne pas dépasser la capacité maximale du seau
      bucket.tokens = Math.min(this.capacity, bucket.tokens + tokensToAdd);
      bucket.lastRefill = now;
    }
  }

  /**
   * CONSOMMATION DE JETONS : Vérifie et consomme des jetons pour un événement donné.
   * 
   * @param {Object} socket - Le socket du client
   * @param {number} cost - Nombre de jetons consommés par cet événement (Défaut: 1)
   * @returns {{ allowed: boolean, remainingTokens: number }}
   */
  consume(socket, cost = 1) {
    const key = this._getIdentifierKey(socket);
    const now = Date.now();

    // Initialisation du seau si c'est la première interaction de cette IP / Cet User
    if (!this.buckets.has(key)) {
      this.buckets.set(key, {
        tokens: this.capacity,
        lastRefill: now
      });
    }

    const bucket = this.buckets.get(key);

    // 1. Rechargement dynamique des jetons selon le temps écoulé
    this._refillBucket(bucket);

    // 2. Vérification de la disponibilité des jetons
    if (bucket.tokens >= cost) {
      bucket.tokens -= cost; // Déduction des jetons
      return {
        allowed: true,
        remainingTokens: Math.floor(bucket.tokens)
      };
    }

    // 3. Trop de requêtes : Rejet de la demande
    console.warn(`[RateLimiter] ⛔ Rate limit dépassé pour la clé '${key}'. Action rejetée.`);
    return {
      allowed: false,
      remainingTokens: Math.floor(bucket.tokens)
    };
  }

  /**
   * GARBAGE COLLECTION : Purge automatique des seaux inactifs pour éviter la saturation RAM.
   */
  _startGarbageCollector() {
    setInterval(() => {
      const now = Date.now();
      const maxIdleTimeMs = 10 * 60 * 1000; // 10 minutes d'inactivité
      let purgedCount = 0;

      for (const [key, bucket] of this.buckets.entries()) {
        if (now - bucket.lastRefill > maxIdleTimeMs) {
          this.buckets.delete(key);
          purgedCount++;
        }
      }

      if (purgedCount > 0) {
        console.log(`[RateLimiter] 🧹 Nettoyage RAM: ${purgedCount} seaux inactifs supprimés.`);
      }
    }, this.gcIntervalMs);
  }
}

module.exports = new RateLimiter();
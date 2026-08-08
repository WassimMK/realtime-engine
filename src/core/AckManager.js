// src/core/AckManager.js
const config = require('../config');

class AckManager {
  constructor() {
    // 1. Cache d'idempotence : Stocke les UUIDs déjà traités pour éviter la double exécution
    // Map<eventId (string), timestamp (number)>
    this.processedEvents = new Map();

    // 2. Registre des envois critiques en attente d'ACK du client : Map<eventId, TimeoutId>
    this.pendingAcks = new Map();

    // TTL par défaut des UUIDs en mémoire (ex: 10 minutes)
    this.idempotencyTtlMs = 10 * 60 * 1000;
  }

  /**
   * IDEMPOTENCE: Vérifie si un événement entrant a déjà été exécuté.
   * Si l'événement est nouveau, il est enregistré et planifié pour être effacé de la RAM après le TTL.
   * 
   * @param {string} eventId - UUID unique transmis avec le message client
   * @returns {boolean} true si le message est NOUVEAU, false s'il s'agit d'un DOUBLON
   */
  isNewEvent(eventId) {
    if (!eventId) {
      // Si aucun UUID n'est fourni, on ne peut pas garantir l'idempotence
      return true;
    }

    if (this.processedEvents.has(eventId)) {
      console.warn(`[AckManager] ⚠️ Doublon détecté pour l'événement ID '${eventId}'. Action ignorée.`);
      return false; // Événement déjà traité
    }

    // Enregistrement de l'UUID
    this.processedEvents.set(eventId, Date.now());

    // GARBAGE COLLECTION : Nettoyage automatique du cache d'idempotence après TTL
    setTimeout(() => {
      this.processedEvents.delete(eventId);
    }, this.idempotencyTtlMs);

    return true;
  }

  /**
   * EXPONENTIAL BACKOFF RETRY: Envoie un événement critique du serveur vers le client
   * et réessaie automatiquement en cas de perte de réponse ou de micro-coupure réseau.
   * 
   * @param {Object} socket - Le socket destinataire
   * @param {string} eventName - Le nom de l'événement (issu de constants/events.js)
   * @param {Object} payload - Les données transmises (DOIT contenir un eventId)
   * @param {number} attempt - Numéro de la tentative actuelle (Défaut: 1)
   */
  sendWithAck(socket, eventName, payload, attempt = 1) {
    const eventId = payload.eventId;

    if (!eventId) {
      console.error('[AckManager] ❌ Erreur: Impossible d\'envoyer un événement critique sans `payload.eventId`.');
      return;
    }

    // Calcul du délai pour cette tentative (Exponential Backoff: Ex: 5s, 10s, 20s...)
    const delay = config.ackTimeoutMs * Math.pow(2, attempt - 1);

    console.log(`[AckManager] 📤 Envoi critique '${eventName}' (ID: ${eventId}) - Tentative ${attempt}/${config.maxAckRetries}`);

    // Émission de l'événement vers le client
    socket.emit(eventName, payload, (clientAckResponse) => {
      // Ce callback est exécuté SI le client renvoie l'ACK à temps
      if (this.pendingAcks.has(eventId)) {
        clearTimeout(this.pendingAcks.get(eventId));
        this.pendingAcks.delete(eventId);
        console.log(`[AckManager] ✅ ACK bien reçu du client pour ID: ${eventId} (Tentative ${attempt})`);
      }
    });

    // Programmation du timer de secours si l'ACK du client n'arrive pas à temps
    const timeoutId = setTimeout(() => {
      if (attempt < config.maxAckRetries) {
        console.warn(`[AckManager] ⏳ Timeout pour ID '${eventId}'. Lancement de la tentative ${attempt + 1}...`);
        this.sendWithAck(socket, eventName, payload, attempt + 1);
      } else {
        console.error(`[AckManager] 💥 ÉCHEC FINAL: Aucun ACK reçu pour l'événement '${eventId}' après ${config.maxAckRetries} tentatives.`);
        this.pendingAcks.delete(eventId);
        // Ici, en production, on enregistre l'échec dans un log critique ou une file "Dead Letter Queue"
      }
    }, delay);

    // Enregistrement du timer actif pour cet événement
    this.pendingAcks.set(eventId, timeoutId);
  }
}

module.exports = new AckManager();
// src/core/SessionStore.js

class SessionStore {
  constructor() {
    // Structure centrale : Map<userId (string), Set<socketId (string)>>
    // On utilise un `Set` au lieu d'un Tableau (`Array`) pour garantir :
    // 1. L'unicité absolue de chaque socketId (aucun doublon possible).
    // 2. Une suppression instantanée en complexité O(1) via `Set.delete()`.
    this.sessions = new Map();
  }

  /**
   * Enregistre un nouveau socket (onglet/appareil) pour un utilisateur donné.
   * 
   * @param {string} userId - L'identifiant extrait du JWT par le middleware
   * @param {string} socketId - Le socket ID généré par Socket.io
   */
  addSession(userId, socketId) {
    if (!userId || !socketId) return;

    // Si c'est la première connexion de l'utilisateur, on initialise un Set vide
    if (!this.sessions.has(userId)) {
      this.sessions.set(userId, new Set());
    }

    const userSockets = this.sessions.get(userId);
    userSockets.add(socketId);

    console.log(`[SessionStore] ➕ Socket '${socketId}' rattaché à '${userId}'. (Onglets actifs: ${userSockets.size})`);
  }

  /**
   * Retire un socket lors de la fermeture d'un onglet ou d'une déconnexion réseau.
   * Exécute le GARBAGE COLLECTION en RAM dès que le dernier onglet est fermé.
   * 
   * @param {string} userId - L'identifiant de l'utilisateur
   * @param {string} socketId - Le socket ID qui s'est déconnecté
   */
  removeSession(userId, socketId) {
    if (!userId || !this.sessions.has(userId)) return;

    const userSockets = this.sessions.get(userId);
    userSockets.delete(socketId);

    console.log(`[SessionStore] ➖ Socket '${socketId}' retiré pour '${userId}'. (Onglets restants: ${userSockets.size})`);

    // GARBAGE COLLECTION AUTOMATIQUE EN RAM
    // Si l'utilisateur n'a plus aucun onglet ouvert (Set vide), on supprime la clé de la Map
    if (userSockets.size === 0) {
      this.sessions.delete(userId);
      console.log(`[SessionStore] 🧹 Nettoyage RAM: '${userId}' n'a plus aucune session active. Clé purgée de la Map.`);
    }
  }

  /**
   * Récupère la liste de TOUS les sockets d'un utilisateur.
   * Utile pour diffuser une notification (ex: "Nouveau message") sur TOUS ses appareils simultanément.
   * 
   * @param {string} userId 
   * @returns {Array<string>} Tableau des socketIds actifs
   */
  getSockets(userId) {
    if (!this.sessions.has(userId)) {
      return [];
    }
    return Array.from(this.sessions.get(userId));
  }

  /**
   * Vérifie si un utilisateur est actuellement connecté sur le système.
   * 
   * @param {string} userId 
   * @returns {boolean}
   */
  isOnline(userId) {
    return this.sessions.has(userId) && this.sessions.get(userId).size > 0;
  }

  /**
   * Fournit des métriques globales sur la charge actuelle du serveur.
   * 
   * @returns {{ totalOnlineUsers: number, totalActiveSockets: number }}
   */
  getStats() {
    let totalSockets = 0;
    for (const socketsSet of this.sessions.values()) {
      totalSockets += socketsSet.size;
    }

    return {
      totalOnlineUsers: this.sessions.size,
      totalActiveSockets: totalSockets
    };
  }
}

module.exports = new SessionStore();
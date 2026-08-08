// src/services/priceFeed.service.js

class PriceFeedService {
  constructor() {
    this.intervalId = null;
    this.currentPrice = 50000.00; // Prix initial BTC/USD
  }

  /**
   * Démarre la boucle de simulation de flux temps réel.
   * 
   * @param {Object} io - L'instance serveur Socket.io
   */
  start(io) {
    if (this.intervalId) return; // Évite les démarrages multiples

    console.log('[PriceFeedService] 📈 Démarrage du générateur de flux financier temps réel...');

    this.intervalId = setInterval(() => {
      // Simulation d'une marche aléatoire (Random Walk) sur le prix
      const variation = (Math.random() - 0.49) * 15;
      this.currentPrice = parseFloat(Math.max(100, this.currentPrice + variation).toFixed(2));

      const tickPayload = {
        symbol: 'BTC/USD',
        price: this.currentPrice,
        timestamp: Date.now()
      };

      // Diffusion ciblée uniquement vers la room 'market'
      io.to('market').emit('feed:market_tick', tickPayload);

    }, 1000); // Émission à une fréquence de 1 Hz (1 tick / sec)
  }

  /**
   * Arrête le générateur de flux lors du Graceful Shutdown.
   */
  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      console.log('[PriceFeedService] 🛑 Generator de flux temps réel arrêté.');
    }
  }
}

module.exports = new PriceFeedService();
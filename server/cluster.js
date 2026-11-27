// Scaling multi-cœurs : un worker Node par cœur CPU, avec redémarrage automatique
// d'un worker qui crashe. C'est la vraie "auto-scaling" possible sans infra cloud —
// une élasticité qui apparaît/disparaît selon le trafic (AWS Auto Scaling Group, etc.)
// demanderait un compte cloud et des machines en plus, pas seulement du code.
//
// Usage : node cluster.js   (au lieu de node server.js)
// Réglage du nombre de workers : WEB_CONCURRENCY=2 node cluster.js (par défaut : tous les cœurs)
require('dotenv').config();
const cluster = require('cluster');
const os = require('os');

const numWorkers = process.env.WEB_CONCURRENCY ? +process.env.WEB_CONCURRENCY : os.cpus().length;

if (cluster.isPrimary) {
  console.log(`\n  Zile Group — mode cluster : ${numWorkers} worker(s) sur ${os.cpus().length} cœur(s) détecté(s)\n`);

  // Le worker finit son arrêt propre par process.exit(0), ce qui n'est PAS distinguable
  // d'un crash côté primaire (code 0, signal null) — on retient donc nous-mêmes si
  // l'arrêt est volontaire pour ne pas relancer un worker à l'infini au shutdown.
  let shuttingDown = false;

  for (let i = 0; i < numWorkers; i++) {
    cluster.fork({ NODE_APP_INSTANCE: String(i) });
  }

  cluster.on('exit', (worker, code, signal) => {
    if (!shuttingDown) {
      console.warn(`  ⚠️  Worker ${worker.process.pid} arrêté (code ${code}, signal ${signal}) — redémarrage...`);
      cluster.fork({ NODE_APP_INSTANCE: String(Math.random()) });
    }
  });

  const stopAll = (signal) => {
    shuttingDown = true;
    for (const id in cluster.workers) cluster.workers[id].process.kill(signal);
  };
  process.on('SIGTERM', () => stopAll('SIGTERM'));
  process.on('SIGINT', () => stopAll('SIGINT'));
} else {
  require('./server.js');
}

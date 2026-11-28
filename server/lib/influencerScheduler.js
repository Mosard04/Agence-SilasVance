// Balayage quotidien des comptes d'influenceurs IA (cahier des charges, Pilier 4
// "Diffusion internationale via IA") : pour chaque persona active, génère UN
// nouveau brouillon de publication par jour — jamais publié automatiquement,
// voir mastra/influencerContent.mjs et routes/admin.js (POST
// /influencer-posts/:id/publish, POST .../mark-published). Même structure que
// lib/churnScheduler.js / lib/b2bProspectingScheduler.js : CommonJS/DB pur, la
// fonction de rédaction (ESM, Mastra) est INJECTÉE par server.js.
const db = require('../db');

// draftInfluencerPost({name, niche, voice, platform}) -> Promise<{caption, usage}>
// (injecté, voir mastra/influencerContent.mjs). notifyDraft(...) -> Promise<void>, optionnel.
async function runInfluencerContentSweep({ draftInfluencerPost, notifyDraft } = {}) {
  const personas = (await db.query("SELECT * FROM ai_influencers WHERE status = 'active'")).rows;
  const results = [];

  for (const persona of personas) {
    // Au plus un brouillon par jour et par persona — protège contre un
    // redémarrage multiple du serveur le même jour (le délai initial du
    // balayage refirerait sinon à chaque redémarrage), même garde-fou que les
    // autres balayages de ce projet.
    const alreadyToday = (await db.query(
      "SELECT id FROM influencer_posts WHERE influencer_id = $1 AND created_at::date = CURRENT_DATE",
      [persona.id]
    )).rows[0];
    results.push({ influencerId: persona.id, name: persona.name, platform: persona.platform, skipped: !!alreadyToday });
    if (!draftInfluencerPost || alreadyToday) continue;

    try {
      const draft = await draftInfluencerPost({
        name: persona.name, niche: persona.niche, voice: persona.voice, platform: persona.platform,
      });
      const { rows } = await db.query(
        'INSERT INTO influencer_posts (influencer_id, platform, caption_draft) VALUES ($1,$2,$3) RETURNING id',
        [persona.id, persona.platform, draft.caption]
      );
      if (notifyDraft) {
        await notifyDraft({ name: persona.name, platform: persona.platform, caption: draft.caption, postId: rows[0].id });
      }
    } catch (err) {
      console.error('Échec de la rédaction pour la persona', persona.id, ':', err.message);
    }
  }
  return results;
}

module.exports = { runInfluencerContentSweep };

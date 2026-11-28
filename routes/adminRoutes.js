const express = require('express');
const pool = require('../db/pool');
const { verifyAdmin } = require('../middlewares/auth');

const router = express.Router();

// --- CONTENTS (Movies & Series) ---

router.get('/api/admin/contents', verifyAdmin, async (req, res) => {
  const result = await pool.query('SELECT * FROM public.contents ORDER BY created_at DESC');
  res.json(result.rows);
});

router.get('/api/admin/contents/:id', verifyAdmin, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM public.contents WHERE id = $1', [req.params.id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Content not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/api/admin/contents', verifyAdmin, async (req, res) => {
  const { title, thumbnail, categories, release_year, language, description, is_published, type, release_date, country, tmdb_id } = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO public.contents 
       (title, thumbnail, categories, release_year, language, description, is_published, type, release_date, country, tmdb_id)
       VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
      [title, thumbnail || null, JSON.stringify(categories || []), release_year || null, language, description || null, is_published !== undefined ? is_published : true, type, release_date || null, country || null, tmdb_id || null]
    );
    res.status(201).json({ message: 'Content added', data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/api/admin/contents/:id', verifyAdmin, async (req, res) => {
  const { title, thumbnail, categories, release_year, language, description, is_published, type, release_date, country, tmdb_id } = req.body;
  try {
    const result = await pool.query(
      `UPDATE public.contents SET
       title = COALESCE($1, title), thumbnail = COALESCE($2, thumbnail),
       categories = COALESCE($3::jsonb, categories), release_year = COALESCE($4, release_year),
       language = COALESCE($5, language), description = COALESCE($6, description),
       is_published = COALESCE($7, is_published), type = COALESCE($8, type),
       release_date = COALESCE($9, release_date), country = COALESCE($10, country),
       tmdb_id = COALESCE($11, tmdb_id), updated_at = NOW()
       WHERE id = $12 RETURNING *`,
      [title, thumbnail, categories ? JSON.stringify(categories) : null, release_year, language, description, is_published, type, release_date, country, tmdb_id, req.params.id]
    );
    res.json({ message: 'Content updated', data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/api/admin/contents/:id', verifyAdmin, async (req, res) => {
  const result = await pool.query('DELETE FROM public.contents WHERE id = $1 RETURNING id', [req.params.id]);
  if (result.rows.length === 0) return res.status(404).json({ error: 'Not found' });
  res.json({ message: 'Deleted', id: req.params.id });
});

// --- EPISODES ---

router.post('/api/admin/episodes', verifyAdmin, async (req, res) => {
  const items = Array.isArray(req.body) ? req.body : [req.body];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const inserted = [];
    for (const ep of items) {
      const r = await client.query(
        `INSERT INTO public.episodes (drama_id, season_number, episode_number, video_url, alpha_url, video_url_expires_at)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [ep.drama_id, ep.season_number || 1, ep.episode_number, ep.video_url || null, ep.alpha_url || null, ep.video_url_expires_at || null]
      );
      inserted.push(r.rows[0]);
    }
    await client.query('COMMIT');
    res.status(201).json({ message: 'Episodes added', data: Array.isArray(req.body) ? inserted : inserted[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ code: err.code, error: err.message });
  } finally {
    client.release();
  }
});

router.patch('/api/admin/episodes/:id', verifyAdmin, async (req, res) => {
  const { season_number, episode_number, video_url, alpha_url, video_url_expires_at } = req.body;
  try {
    const result = await pool.query(
      `UPDATE public.episodes SET
       season_number = COALESCE($1, season_number), episode_number = COALESCE($2, episode_number),
       video_url = $3, alpha_url = $4, video_url_expires_at = $5
       WHERE id = $6 RETURNING *`,
      [season_number, episode_number, video_url ?? null, alpha_url ?? null, video_url_expires_at ?? null, req.params.id]
    );
    res.json({ message: 'Episode updated', data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/api/admin/episodes/:id', verifyAdmin, async (req, res) => {
  await pool.query('DELETE FROM public.episodes WHERE id = $1', [req.params.id]);
  res.json({ message: 'Episode deleted', id: req.params.id });
});

// --- BANNERS ---

router.post('/api/admin/banners', verifyAdmin, async (req, res) => {
  const { banner_number, drama_id, title, media_type, media_url } = req.body;
  try {
    const result = await pool.query(
      'INSERT INTO public.banners (banner_number, drama_id, title, media_type, media_url) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [banner_number, drama_id || null, title, media_type, media_url]
    );
    res.status(201).json({ message: 'Banner added', data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/api/admin/banners/:id', verifyAdmin, async (req, res) => {
  const { banner_number, drama_id, title, media_type, media_url } = req.body;
  try {
    const result = await pool.query(
      `UPDATE public.banners SET
       banner_number = COALESCE($1, banner_number),
       drama_id = COALESCE($2, drama_id),
       title = COALESCE($3, title),
       media_type = COALESCE($4, media_type),
       media_url = COALESCE($5, media_url)
       WHERE id = $6 RETURNING *`,
      [banner_number, drama_id, title, media_type, media_url, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Banner not found' });
    res.json({ message: 'Banner updated', data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/api/admin/banners/:id', verifyAdmin, async (req, res) => {
  await pool.query('DELETE FROM public.banners WHERE id = $1', [req.params.id]);
  res.json({ message: 'Banner deleted', id: req.params.id });
});

module.exports = router;

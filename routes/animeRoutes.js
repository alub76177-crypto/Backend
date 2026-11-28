const express = require('express');
const pool = require('../db/pool');
const { verifyAdmin } = require('../middlewares/auth');

const router = express.Router();

// Create Anime (Movie or Series)
router.post('/api/admin/anime', verifyAdmin, async (req, res) => {
  const {
    title, description, thumbnail_url, poster_url,
    type, categories, language, country, is_published
  } = req.body;

  try {
    const result = await pool.query(
      `INSERT INTO public.anime
       (title, description, thumbnail_url, poster_url, type, categories, language, country, is_published)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)
       RETURNING *`,
      [
        title,
        description || null,
        thumbnail_url || null,
        poster_url || null,
        type,
        JSON.stringify(Array.isArray(categories) ? categories : []),
        language,
        country || null,
        is_published ?? false
      ]
    );
    res.status(201).json({ message: 'Anime created', data: result.rows[0] });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// List / Search Anime with Nested Episodes
router.get('/api/admin/anime', verifyAdmin, async (req, res) => {
  try {
    const { id, q, prefix, limit } = req.query;
    const params = [];
    const where = [];

    if (id) {
      params.push(id);
      where.push(`a.id = $${params.length}`);
    }
    if (prefix) {
      params.push(`${prefix}%`);
      where.push(`a.title ILIKE $${params.length}`);
    }
    if (q) {
      const words = q.trim().split(/\s+/).filter(Boolean);
      for (const w of words) {
        params.push(`%${w}%`);
        where.push(`a.title ILIKE $${params.length}`);
      }
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const orderClause = (prefix || q) ? 'ORDER BY a.title ASC' : 'ORDER BY a.created_at DESC';
    const limitVal = Math.min(parseInt(limit, 10) || 100, 200);
    params.push(limitVal);

    const sql = `
      SELECT a.*,
             COALESCE(
               json_agg(
                 json_build_object(
                   'id', e.id,
                   'season_number', e.season_number,
                   'episode_number', e.episode_number,
                   'video_url', e.video_url,
                   'alpha_url', e.alpha_url,
                   'video_url_expires_at', e.video_url_expires_at
                 ) ORDER BY e.season_number ASC, e.episode_number ASC
               ) FILTER (WHERE e.id IS NOT NULL),
               '[]'::json
             ) AS anime_episodes
      FROM public.anime a
      LEFT JOIN public.anime_episodes e ON e.anime_id = a.id
      ${whereClause}
      GROUP BY a.id
      ${orderClause}
      LIMIT $${params.length}
    `;

    const result = await pool.query(sql, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update Anime
router.patch('/api/admin/anime/:id', verifyAdmin, async (req, res) => {
  const {
    title, description, thumbnail_url, poster_url,
    type, categories, language, country, is_published
  } = req.body;

  try {
    const sets = [];
    const params = [];

    if (title !== undefined) { params.push(title); sets.push(`title = $${params.length}`); }
    if (description !== undefined) { params.push(description); sets.push(`description = $${params.length}`); }
    if (thumbnail_url !== undefined) { params.push(thumbnail_url); sets.push(`thumbnail_url = $${params.length}`); }
    if (poster_url !== undefined) { params.push(poster_url); sets.push(`poster_url = $${params.length}`); }
    if (type !== undefined) { params.push(type); sets.push(`type = $${params.length}`); }
    if (categories !== undefined) {
      params.push(JSON.stringify(Array.isArray(categories) ? categories : []));
      sets.push(`categories = $${params.length}::jsonb`);
    }
    if (language !== undefined) { params.push(language); sets.push(`language = $${params.length}`); }
    if (country !== undefined) { params.push(country); sets.push(`country = $${params.length}`); }
    if (is_published !== undefined) { params.push(is_published); sets.push(`is_published = $${params.length}`); }

    if (sets.length === 0) return res.status(400).json({ error: 'No fields to update' });

    params.push(req.params.id);
    const result = await pool.query(
      `UPDATE public.anime SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING *`,
      params
    );
    res.json(result.rows[0] || {});
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete Anime
router.delete('/api/admin/anime/:id', verifyAdmin, async (req, res) => {
  try {
    await pool.query('DELETE FROM public.anime WHERE id = $1', [req.params.id]);
    res.json({ message: 'Anime deleted', id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// List Anime Episodes
router.get('/api/admin/anime-episodes', verifyAdmin, async (req, res) => {
  try {
    const { anime_id, season_number, episode_number, limit } = req.query;
    const params = [];
    const where = [];

    if (anime_id) { params.push(anime_id); where.push(`anime_id = $${params.length}`); }
    if (season_number) { params.push(parseInt(season_number, 10)); where.push(`season_number = $${params.length}`); }
    if (episode_number) { params.push(parseInt(episode_number, 10)); where.push(`episode_number = $${params.length}`); }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const limitVal = Math.min(parseInt(limit, 10) || 100, 500);
    params.push(limitVal);

    const result = await pool.query(
      `SELECT * FROM public.anime_episodes
       ${whereClause}
       ORDER BY season_number ASC, episode_number ASC
       LIMIT $${params.length}`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Add Anime Episode
router.post('/api/admin/anime-episodes', verifyAdmin, async (req, res) => {
  const { anime_id, season_number, episode_number, video_url, alpha_url, video_url_expires_at } = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO public.anime_episodes
       (anime_id, season_number, episode_number, video_url, alpha_url, video_url_expires_at)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [
        anime_id,
        season_number || 1,
        episode_number,
        video_url || null,
        alpha_url || null,
        video_url_expires_at || null
      ]
    );
    res.status(201).json({ message: 'Anime episode added', data: result.rows[0] });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Edit Anime Episode
router.patch('/api/admin/anime-episodes/:id', verifyAdmin, async (req, res) => {
  const { season_number, episode_number, video_url, alpha_url, video_url_expires_at } = req.body;
  try {
    const result = await pool.query(
      `UPDATE public.anime_episodes
       SET season_number = COALESCE($1, season_number),
           episode_number = COALESCE($2, episode_number),
           video_url = $3,
           alpha_url = $4,
           video_url_expires_at = $5
       WHERE id = $6 RETURNING *`,
      [
        season_number,
        episode_number,
        video_url ?? null,
        alpha_url ?? null,
        video_url_expires_at ?? null,
        req.params.id
      ]
    );
    res.json({ message: 'Anime episode updated', data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete Anime Episode
router.delete('/api/admin/anime-episodes/:id', verifyAdmin, async (req, res) => {
  try {
    await pool.query('DELETE FROM public.anime_episodes WHERE id = $1', [req.params.id]);
    res.json({ message: 'Anime episode deleted', id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
